"""
main.py — сервер магазина «БайтМаркет» на фреймворке FastAPI (практические работы № 3 и № 4).

Что делает сервер:
  1. Отдаёт страницы сайта (папка static: HTML, CSS, JavaScript, картинки).
  2. Отвечает на запросы JavaScript по адресам /api/... (это API сервера):
       товары, регистрация, вход и выход, список сравнения, обратная связь.
  3. Хранит данные в базе SQLite (файл shop.db, см. database.py).

Запуск на своём компьютере (в папке проекта):
    python -m pip install -r requirements.txt
    python -m uvicorn main:app --reload
После запуска сайт открывается по адресу http://127.0.0.1:8000,
а автоматическая документация API — по адресу http://127.0.0.1:8000/docs

ПР 4: запуск в Docker и на хостинге — см. Dockerfile и README.md.
"""

import hashlib
import hmac
import json
import secrets
import sqlite3
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from database import CATEGORIES, get_connection, init_db

# Сколько товаров можно сравнивать одновременно (по заданию варианта — две-три модели).
COMPARE_MAX = 3

# Имя cookie, в которой браузер хранит номер сессии (кто вошёл).
SESSION_COOKIE = "session"

# Сколько дней действует вход. Сервер сам проверяет срок по дате создания сессии (created_at).
SESSION_DAYS = 7

# Сколько товаров каталог отдаёт за один раз (кнопка «Показать ещё» загружает следующую порцию).
PAGE_SIZE = 8

# app — само приложение FastAPI. К нему «привязываются» все адреса (маршруты).
app = FastAPI(title="БайтМаркет API")

# При запуске сервера создаём таблицы базы данных и заполняем товарами (если база пустая).
init_db()



# МОДЕЛИ ДАННЫХ
# Pydantic-модель описывает, какие поля должны прийти в JSON от браузера.
# FastAPI сам проверяет запрос: если поля нет или тип не тот — сразу ответ с ошибкой 422.


class RegisterData(BaseModel):
    login: str
    name: str
    email: str
    phone: str = ""          # необязательное поле: по умолчанию пустая строка
    password: str


class LoginData(BaseModel):
    login: str
    password: str


class FeedbackData(BaseModel):
    name: str
    email: str
    message: str


class PasswordData(BaseModel):
    old_password: str
    new_password: str


class MergeData(BaseModel):
    ids: list[int]           # номера товаров из гостевого сравнения (хранилось в браузере)



# ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ


def hash_password(password, salt):
    """
    Хэширование пароля алгоритмом PBKDF2 (SHA-256, 100 000 повторений).

    Хэш — «отпечаток» пароля: из него нельзя получить пароль обратно.
    Соль (salt) — случайная строка, своя у каждого пользователя. Из-за неё одинаковые пароли
    у разных пользователей дают разные хэши, и готовые таблицы подбора паролей не помогают.
    100 000 повторений делают подбор пароля перебором очень медленным.
    """
    result = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000)
    return result.hex()   # байты → строка из шестнадцатеричных цифр


def normalize(text):
    """
    Привести логин или почту к одному виду: убрать пробелы по краям (strip) и сделать
    все буквы маленькими (lower). Так «Ivan», «ivan » и «IVAN» — один и тот же логин.
    """
    return text.strip().lower()


def is_email_valid(email):
    """Простая проверка почты: есть «@», после неё точка, нет пробелов (как в contacts.js)."""
    at = email.find("@")
    dot = email.rfind(".")
    return at > 0 and dot > at + 1 and dot < len(email) - 1 and " " not in email


def product_to_dict(row):
    """
    Строку из таблицы products превратить в словарь для ответа в JSON.
    Характеристики хранятся в базе строкой JSON — json.loads превращает её обратно в словарь.
    """
    return {
        "id": row["id"],
        "name": row["name"],
        "category": row["category"],
        "category_name": CATEGORIES[row["category"]],   # название категории по-русски
        "brand": row["brand"],
        "price": row["price"],
        "image": row["image"],
        "short": row["short"],
        "description": row["description"],
        "specs": json.loads(row["specs"]),
    }


def user_to_dict(row):
    """Данные пользователя для ответа. Хэш пароля и соль наружу не отдаём никогда."""
    return {
        "id": row["id"],
        "login": row["login"],
        "name": row["name"],
        "email": row["email"],
        "phone": row["phone"],
    }


def cookie_options(request):
    """
    Параметры cookie сессии. Они должны быть одинаковыми и при установке, и при удалении cookie:
    браузер удаляет cookie, только если совпадают её свойства.
      httponly=True — JavaScript на странице не может прочитать cookie (защита от кражи);
      samesite="lax" — cookie не отправляется с запросами, которые начались на чужих сайтах;
      secure — ПР 4: если сайт открыт по HTTPS, cookie передаётся только по защищённому соединению.
               На своём компьютере (http://127.0.0.1) — выключено, иначе вход не работал бы.
    request.url.scheme — «http» или «https»: каким протоколом браузер открыл сайт.
    """
    return {"httponly": True, "samesite": "lax", "secure": request.url.scheme == "https"}


def delete_expired_sessions(connection):
    """
    Удалить из базы просроченные сессии (старше SESSION_DAYS дней).
    datetime('now', '-7 days') — функция SQLite: текущее время минус 7 дней.
    Вызывается при каждом входе, поэтому таблица sessions не разрастается.
    """
    connection.execute("DELETE FROM sessions WHERE created_at <= datetime('now', ?)",
                       ("-" + str(SESSION_DAYS) + " days",))


def get_current_user(request):
    """
    Кто сейчас вошёл? Берём номер сессии из cookie и ищем его в таблице sessions.
    JOIN соединяет две таблицы: по user_id из sessions находим строку в users.
    Срок сессии проверяет сервер: сессия старше SESSION_DAYS дней не принимается,
    даже если браузер ещё прислал cookie.
    Возвращает строку пользователя или None, если никто не вошёл.
    """
    token = request.cookies.get(SESSION_COOKIE)
    if token is None:
        return None
    connection = get_connection()
    user = connection.execute(
        "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id "
        "WHERE sessions.token = ? AND sessions.created_at > datetime('now', ?)",
        (token, "-" + str(SESSION_DAYS) + " days"),
    ).fetchone()
    connection.close()
    return user


def require_user(request):
    """
    То же, что get_current_user, но если никто не вошёл — ошибка 401 (Unauthorized, «не авторизован»).
    HTTPException прерывает обработку запроса и отправляет браузеру ответ с этим кодом.
    """
    user = get_current_user(request)
    if user is None:
        raise HTTPException(status_code=401, detail="Войдите в аккаунт.")
    return user


def start_session(request, response, user_id):
    """
    Начать сессию после входа или регистрации.
    secrets.token_hex(32) — случайная строка из 64 символов, которую невозможно угадать.
    Она записывается в базу и в cookie браузера.
    Каждый вход в новом браузере (на новом устройстве) создаёт свою сессию — так можно быть
    в аккаунте и с компьютера, и с телефона. «Выйти» закрывает только сессию этого браузера,
    «Выйти на всех устройствах» — все сессии пользователя.
    """
    token = secrets.token_hex(32)
    connection = get_connection()
    delete_expired_sessions(connection)
    connection.execute("INSERT INTO sessions (token, user_id) VALUES (?, ?)", (token, user_id))
    connection.commit()
    connection.close()
    response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_DAYS * 24 * 3600, **cookie_options(request))


def add_product_to_compare(connection, user_id, product_id):
    """
    Добавить товар в сравнение пользователя с проверками. Используется в двух местах:
    в POST /api/compare/{id} и при переносе гостевого сравнения в аккаунт.
    Возвращает пару (код, текст):
      (200, ...) — добавлен или уже был; (404, ...) — товара нет;
      (400, ...) — уже 3 товара или другая категория.
    """
    product = connection.execute("SELECT id, category FROM products WHERE id = ?", (product_id,)).fetchone()
    if product is None:
        return 404, "Товар не найден."

    already = connection.execute(
        "SELECT 1 FROM compare WHERE user_id = ? AND product_id = ?", (user_id, product_id)
    ).fetchone()
    if already is not None:
        return 200, "Этот товар уже в сравнении."

    count = connection.execute("SELECT COUNT(*) FROM compare WHERE user_id = ?", (user_id,)).fetchone()[0]
    if count >= COMPARE_MAX:
        return 400, "В сравнении уже 3 товара. Уберите один, чтобы добавить новый."

    # Категория товаров, которые уже в сравнении. JOIN соединяет таблицы compare и products по номеру товара.
    # LIMIT 1 — достаточно одной строки: все товары в сравнении из одной категории.
    first = connection.execute(
        "SELECT products.category FROM compare JOIN products ON products.id = compare.product_id "
        "WHERE compare.user_id = ? LIMIT 1",
        (user_id,),
    ).fetchone()
    if first is not None and first["category"] != product["category"]:
        return 400, ("Сравнивать можно только товары одной категории. Сейчас в сравнении: "
                     + CATEGORIES[first["category"]] + ". Очистите сравнение, чтобы выбрать другую категорию.")

    connection.execute("INSERT INTO compare (user_id, product_id) VALUES (?, ?)", (user_id, product_id))
    connection.commit()
    return 200, "Товар добавлен в сравнение."



# ТОВАРЫ
# @app.get("адрес") — эта функция отвечает на GET-запросы по этому адресу.
# Что функция вернёт (словарь или список), FastAPI сам переведёт в JSON.


@app.get("/api/products")
def get_products():
    """Все товары каталога (ORDER BY id — по порядку номеров)."""
    connection = get_connection()
    rows = connection.execute("SELECT * FROM products ORDER BY id").fetchall()
    connection.close()
    return [product_to_dict(row) for row in rows]


@app.get("/api/catalog")
def get_catalog(category: str = "all", brand: str = "all", min_price: int = 0, max_price: int = 0,
                q: str = "", sort: str = "default", offset: int = 0, limit: int = PAGE_SIZE):
    """
    Каталог с фильтрами, сортировкой и загрузкой порциями (кнопка «Показать ещё»).
    Параметры приходят в адресе: /api/catalog?category=mouse&min_price=1000&offset=8
    (FastAPI сам переводит их в нужный тип; если вместо числа текст — ответ 422).
      category, brand — "all" значит «не фильтровать»;
      min_price, max_price — 0 значит «нет границы»; если обе > 0 и «от» больше «до» — пустой список;
      q — поиск без учёта регистра по названию, краткому описанию и производителю;
      sort — default (по номеру), price-asc, price-desc, name;
      offset — сколько товаров пропустить, limit — сколько вернуть.
    Ответ: items — товары этой порции, total — сколько всего подходит под фильтры,
           brands — производители выбранной категории (для выпадающего списка).
    """
    if min_price < 0 or max_price < 0:
        raise HTTPException(status_code=400, detail="Цена не может быть отрицательной.")
    if offset < 0 or limit < 1 or limit > 50:
        raise HTTPException(status_code=400, detail="Неверные параметры порции.")

    # 1. Категория, производитель и цена — фильтруем в SQL. Условия собираем списком,
    #    значения передаём параметрами «?» (защита от SQL-инъекций).
    conditions = []
    params = []
    if category != "all":
        conditions.append("category = ?")
        params.append(category)
    if brand != "all":
        conditions.append("brand = ?")
        params.append(brand)
    if min_price > 0:
        conditions.append("price >= ?")
        params.append(min_price)
    if max_price > 0:
        conditions.append("price <= ?")
        params.append(max_price)
    sql = "SELECT * FROM products"
    if conditions:
        sql += " WHERE " + " AND ".join(conditions)
    sql += " ORDER BY id"

    connection = get_connection()
    rows = connection.execute(sql, params).fetchall()
    # Производители выбранной категории — для списка «Производитель» (без учёта остальных фильтров).
    if category != "all":
        brand_rows = connection.execute("SELECT DISTINCT brand FROM products WHERE category = ? ORDER BY brand",
                                        (category,)).fetchall()
    else:
        brand_rows = connection.execute("SELECT DISTINCT brand FROM products ORDER BY brand").fetchall()
    connection.close()
    brands = [row["brand"] for row in brand_rows]

    # «от» больше «до» — ни один товар не подходит.
    if min_price > 0 and max_price > 0 and min_price > max_price:
        rows = []

    # 2. Поиск. Делаем в Python, а не в SQL: функция lower() в SQLite не умеет
    #    переводить в нижний регистр русские буквы, а str.lower() в Python умеет.
    query = q.strip().lower()
    if query != "":
        found = []
        for row in rows:
            text = (row["name"] + " " + row["short"] + " " + row["brand"]).lower()
            if query in text:
                found.append(row)
        rows = found

    # 3. Сортировка. key — по какому значению сравнивать товары.
    if sort == "price-asc":
        rows = sorted(rows, key=lambda row: row["price"])
    elif sort == "price-desc":
        rows = sorted(rows, key=lambda row: row["price"], reverse=True)
    elif sort == "name":
        rows = sorted(rows, key=lambda row: row["name"].lower())

    # 4. Порция: срез списка [offset : offset + limit].
    page = rows[offset:offset + limit]
    return {
        "items": [product_to_dict(row) for row in page],
        "total": len(rows),
        "offset": offset,
        "limit": limit,
        "brands": brands,
    }


@app.get("/api/products/{product_id}")
def get_product(product_id: int):
    """
    Один товар по номеру. {product_id} в адресе — параметр: /api/products/5 → product_id = 5.
    ": int" — FastAPI сам проверит, что это число. Если товара нет — ошибка 404 (Not Found).
    """
    connection = get_connection()
    row = connection.execute("SELECT * FROM products WHERE id = ?", (product_id,)).fetchone()
    connection.close()
    if row is None:
        raise HTTPException(status_code=404, detail="Товар не найден.")
    return product_to_dict(row)



# РЕГИСТРАЦИЯ, ВХОД, ВЫХОД
# @app.post — функция отвечает на POST-запросы (отправка данных на сервер).


@app.post("/api/register")
def register(data: RegisterData, request: Request, response: Response):
    """
    Регистрация нового пользователя.
    Данные проверяются на сервере, даже если их уже проверил JavaScript:
    запрос можно отправить в обход страницы, поэтому сервер никогда не доверяет браузеру.
    Ошибка 400 (Bad Request) — неверные данные.
    """
    login = normalize(data.login)     # логин и почту храним в одном виде: без пробелов по краям, маленькими буквами
    name = data.name.strip()
    email = normalize(data.email)
    phone = data.phone.strip()

    if len(login) < 3 or " " in login:
        raise HTTPException(status_code=400, detail="Логин — не меньше 3 символов, без пробелов.")
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Введите имя (не меньше 2 букв).")
    if not is_email_valid(email):
        raise HTTPException(status_code=400, detail="Введите почту в формате name@mail.ru.")
    if len(data.password) < 6:
        raise HTTPException(status_code=400, detail="Пароль — не меньше 6 символов.")

    salt = secrets.token_hex(16)                       # своя случайная соль для этого пользователя
    password_hash = hash_password(data.password, salt)  # сам пароль в базу не попадает

    connection = get_connection()
    # Одну почту нельзя зарегистрировать дважды (в базе на почту стоит уникальный индекс).
    if connection.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone() is not None:
        connection.close()
        raise HTTPException(status_code=400, detail="Эта почта уже зарегистрирована.")
    try:
        cursor = connection.execute(
            "INSERT INTO users (login, name, email, phone, password_hash, salt) VALUES (?, ?, ?, ?, ?, ?)",
            (login, name, email, phone, password_hash, salt),
        )
        connection.commit()
    except sqlite3.IntegrityError:
        # У столбца login стоит UNIQUE: если такой логин уже есть, база не даст добавить второй.
        # (Почту проверили выше; если две регистрации пришли одновременно, её тоже остановит база.)
        connection.close()
        raise HTTPException(status_code=400, detail="Такой логин уже занят.")
    user_id = cursor.lastrowid   # номер, который база назначила новому пользователю
    user = connection.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    connection.close()

    start_session(request, response, user_id)   # после регистрации сразу входим
    return user_to_dict(user)


@app.post("/api/login")
def login(data: LoginData, request: Request, response: Response):
    """
    Вход: находим пользователя по логину, хэшируем введённый пароль с его солью
    и сравниваем с сохранённым хэшем.
    hmac.compare_digest сравнивает строки за одинаковое время — так по времени ответа
    нельзя понять, сколько символов совпало.
    При любой ошибке — одно сообщение «Неверный логин или пароль»: нельзя узнать, какие логины существуют.
    """
    connection = get_connection()
    user = connection.execute("SELECT * FROM users WHERE login = ?", (normalize(data.login),)).fetchone()
    connection.close()

    if user is None or not hmac.compare_digest(hash_password(data.password, user["salt"]), user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль.")

    start_session(request, response, user["id"])
    return user_to_dict(user)


@app.post("/api/logout")
def logout(request: Request, response: Response):
    """
    «Выйти» — выход только в ЭТОМ браузере: удаляем его сессию из базы и cookie.
    В других браузерах и на других устройствах пользователь остаётся в аккаунте.
    delete_cookie получает те же параметры (secure, httponly, samesite), что и set_cookie, —
    иначе на HTTPS браузер не удалит cookie.
    """
    token = request.cookies.get(SESSION_COOKIE)
    if token is not None:
        connection = get_connection()
        connection.execute("DELETE FROM sessions WHERE token = ?", (token,))
        connection.commit()
        connection.close()
    response.delete_cookie(SESSION_COOKIE, **cookie_options(request))
    return {"message": "Вы вышли из аккаунта в этом браузере."}


@app.post("/api/logout-all")
def logout_all(request: Request, response: Response):
    """«Выйти на всех устройствах» — удаляем ВСЕ сессии пользователя."""
    user = require_user(request)
    connection = get_connection()
    connection.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
    connection.commit()
    connection.close()
    response.delete_cookie(SESSION_COOKIE, **cookie_options(request))
    return {"message": "Вы вышли из аккаунта на всех устройствах."}


@app.post("/api/password")
def change_password(data: PasswordData, request: Request, response: Response):
    """
    Смена пароля в личном кабинете.
    1. Проверяем текущий пароль (так чужой человек за открытым компьютером не сменит пароль).
    2. Сохраняем хэш нового пароля с новой солью.
    3. Удаляем ВСЕ сессии пользователя: на других устройствах старый вход больше не принимается.
    4. В этом браузере начинаем новую сессию, чтобы пользователь остался в аккаунте.
    """
    user = require_user(request)
    if not hmac.compare_digest(hash_password(data.old_password, user["salt"]), user["password_hash"]):
        raise HTTPException(status_code=400, detail="Текущий пароль введён неверно.")
    if len(data.new_password) < 6:
        raise HTTPException(status_code=400, detail="Новый пароль — не меньше 6 символов.")
    if data.new_password == data.old_password:
        raise HTTPException(status_code=400, detail="Новый пароль совпадает с текущим.")

    salt = secrets.token_hex(16)
    connection = get_connection()
    connection.execute("UPDATE users SET password_hash = ?, salt = ? WHERE id = ?",
                       (hash_password(data.new_password, salt), salt, user["id"]))
    connection.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
    connection.commit()
    connection.close()
    start_session(request, response, user["id"])
    return {"message": "Пароль изменён. На других устройствах нужно войти заново."}


@app.get("/api/my-messages")
def my_messages(request: Request):
    """Сообщения, которые пользователь отправил из формы контактов, когда был в аккаунте (новые сверху)."""
    user = require_user(request)
    connection = get_connection()
    rows = connection.execute(
        "SELECT id, text, created_at FROM messages WHERE user_id = ? ORDER BY id DESC", (user["id"],)
    ).fetchall()
    connection.close()
    return [{"id": row["id"], "text": row["text"], "created_at": row["created_at"]} for row in rows]


@app.get("/api/me")
def me(request: Request):
    """
    Кто сейчас вошёл. Если никто — ответ null (в JSON это «ничего»), а не ошибка:
    этот запрос делает каждая страница, и для гостя это обычная ситуация.
    """
    user = get_current_user(request)
    if user is None:
        return None
    return user_to_dict(user)



# СПИСОК СРАВНЕНИЯ (у каждого пользователя свой, хранится в таблице compare)


@app.get("/api/compare")
def get_compare(request: Request):
    """Товары в сравнении у текущего пользователя (JOIN: из compare берём номера, из products — данные)."""
    user = require_user(request)
    connection = get_connection()
    rows = connection.execute(
        "SELECT products.* FROM compare JOIN products ON products.id = compare.product_id "
        "WHERE compare.user_id = ? ORDER BY compare.added_at",
        (user["id"],),
    ).fetchall()
    connection.close()
    return [product_to_dict(row) for row in rows]


@app.post("/api/compare/{product_id}")
def add_to_compare(product_id: int, request: Request):
    """
    Добавить товар в сравнение. Все проверки — в add_product_to_compare (выше):
    товар есть; он ещё не добавлен; товаров не больше 3; та же категория, что уже в сравнении.
    Проверки делает сервер, поэтому их нельзя обойти, отправив запрос в обход страницы.
    """
    user = require_user(request)
    connection = get_connection()
    code, text = add_product_to_compare(connection, user["id"], product_id)
    connection.close()
    if code != 200:
        raise HTTPException(status_code=code, detail=text)
    return {"message": text}


@app.post("/api/compare-merge")
def merge_compare(data: MergeData, request: Request):
    """
    Перенос гостевого сравнения в аккаунт после входа или регистрации.
    Пока пользователь был гостем, номера товаров хранились в браузере (localStorage).
    Добавляем их по одному с теми же проверками; что не подошло (4-й товар, другая категория) — пропускаем.
    """
    user = require_user(request)
    connection = get_connection()
    added = 0
    skipped = 0
    for product_id in data.ids[:10]:          # больше 10 номеров не принимаем
        code, text = add_product_to_compare(connection, user["id"], product_id)
        if code == 200 and text == "Товар добавлен в сравнение.":
            added += 1
        elif code != 200:
            skipped += 1
    connection.close()
    return {"added": added, "skipped": skipped}


@app.delete("/api/compare/{product_id}")
def remove_from_compare(product_id: int, request: Request):
    """Убрать один товар из сравнения. @app.delete — ответ на DELETE-запрос (удаление)."""
    user = require_user(request)
    connection = get_connection()
    connection.execute("DELETE FROM compare WHERE user_id = ? AND product_id = ?", (user["id"], product_id))
    connection.commit()
    connection.close()
    return {"message": "Товар убран из сравнения."}


@app.delete("/api/compare")
def clear_compare(request: Request):
    """Очистить весь список сравнения пользователя."""
    user = require_user(request)
    connection = get_connection()
    connection.execute("DELETE FROM compare WHERE user_id = ?", (user["id"],))
    connection.commit()
    connection.close()
    return {"message": "Сравнение очищено."}



# ОБРАТНАЯ СВЯЗЬ


@app.post("/api/feedback")
def send_feedback(data: FeedbackData, request: Request):
    """Сохранить сообщение из формы контактов в таблицу messages. Если пользователь вошёл — запомнить, кто это."""
    name = data.name.strip()
    email = data.email.strip()
    text = data.message.strip()

    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Введите имя (не меньше 2 букв).")
    if not is_email_valid(email):
        raise HTTPException(status_code=400, detail="Почта введена неверно.")
    if len(text) < 10:
        raise HTTPException(status_code=400, detail="Сообщение — не меньше 10 символов.")

    user = get_current_user(request)
    user_id = user["id"] if user is not None else None

    connection = get_connection()
    connection.execute(
        "INSERT INTO messages (name, email, text, user_id) VALUES (?, ?, ?, ?)",
        (name, email, text, user_id),
    )
    connection.commit()
    connection.close()
    return {"message": "Сообщение сохранено."}



# ПРОВЕРКА РАБОТЫ СЕРВЕРА (ПР 4)
# Хостинг и Docker периодически открывают этот адрес: ответ 200 значит «сервер жив».


@app.get("/api/health")
def health():
    """Проверка, что сервер запущен и база данных доступна."""
    connection = get_connection()
    count = connection.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    connection.close()
    return {"status": "ok", "products": count}



# СТРАНИЦЫ САЙТА
# StaticFiles отдаёт файлы из папки static как есть: /catalog.html, /style.css, /js/catalog.js...
# html=True — по адресу «/» открывается index.html.
# Подключается в самом конце, чтобы адреса /api/... выше обрабатывались первыми.

app.mount("/", StaticFiles(directory=Path(__file__).parent / "static", html=True), name="static")
