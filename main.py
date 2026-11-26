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


def get_current_user(request):
    """
    Кто сейчас вошёл? Берём номер сессии из cookie и ищем его в таблице sessions.
    JOIN соединяет две таблицы: по user_id из sessions находим строку в users.
    Возвращает строку пользователя или None, если никто не вошёл.
    """
    token = request.cookies.get(SESSION_COOKIE)
    if token is None:
        return None
    connection = get_connection()
    user = connection.execute(
        "SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id "
        "WHERE sessions.token = ?",
        (token,),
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
      httponly=True — JavaScript на странице не может прочитать cookie (защита от кражи);
      samesite="lax" — cookie не отправляется с запросами, которые начались на чужих сайтах;
      max_age — сколько секунд помнить вход (7 дней);
      secure — ПР 4: если сайт открыт по HTTPS, cookie отправляется только по защищённому
               соединению и её нельзя перехватить. На своём компьютере (http://127.0.0.1) — выключено,
               иначе вход не работал бы.
    request.url.scheme — «http» или «https»: каким протоколом браузер открыл сайт.
    """
    token = secrets.token_hex(32)
    connection = get_connection()
    connection.execute("INSERT INTO sessions (token, user_id) VALUES (?, ?)", (token, user_id))
    connection.commit()
    connection.close()
    is_https = (request.url.scheme == "https")
    response.set_cookie(SESSION_COOKIE, token, httponly=True, samesite="lax",
                        max_age=7 * 24 * 3600, secure=is_https)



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
    login = data.login.strip()
    name = data.name.strip()
    email = data.email.strip()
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
    try:
        cursor = connection.execute(
            "INSERT INTO users (login, name, email, phone, password_hash, salt) VALUES (?, ?, ?, ?, ?, ?)",
            (login, name, email, phone, password_hash, salt),
        )
        connection.commit()
    except sqlite3.IntegrityError:
        # У столбца login стоит UNIQUE: если такой логин уже есть, база не даст добавить второй.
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
    user = connection.execute("SELECT * FROM users WHERE login = ?", (data.login.strip(),)).fetchone()
    connection.close()

    if user is None or not hmac.compare_digest(hash_password(data.password, user["salt"]), user["password_hash"]):
        raise HTTPException(status_code=401, detail="Неверный логин или пароль.")

    start_session(request, response, user["id"])
    return user_to_dict(user)


@app.post("/api/logout")
def logout(request: Request, response: Response):
    """Выход: удаляем сессию из базы и cookie из браузера."""
    token = request.cookies.get(SESSION_COOKIE)
    if token is not None:
        connection = get_connection()
        connection.execute("DELETE FROM sessions WHERE token = ?", (token,))
        connection.commit()
        connection.close()
    response.delete_cookie(SESSION_COOKIE)
    return {"message": "Вы вышли из аккаунта."}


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
    Добавить товар в сравнение. Проверяем:
      товар есть; он ещё не добавлен; товаров не больше 3;
      товар той же категории, что уже лежат в сравнении (ноутбук с клавиатурой сравнивать бессмысленно —
      у них разные характеристики).
    """
    user = require_user(request)
    connection = get_connection()

    product = connection.execute("SELECT id, category FROM products WHERE id = ?", (product_id,)).fetchone()
    if product is None:
        connection.close()
        raise HTTPException(status_code=404, detail="Товар не найден.")

    already = connection.execute(
        "SELECT 1 FROM compare WHERE user_id = ? AND product_id = ?", (user["id"], product_id)
    ).fetchone()
    if already is not None:
        connection.close()
        return {"message": "Этот товар уже в сравнении."}

    count = connection.execute("SELECT COUNT(*) FROM compare WHERE user_id = ?", (user["id"],)).fetchone()[0]
    if count >= COMPARE_MAX:
        connection.close()
        raise HTTPException(status_code=400, detail="В сравнении уже 3 товара. Уберите один, чтобы добавить новый.")

    # Категория товаров, которые уже в сравнении. JOIN соединяет таблицы compare и products по номеру товара.
    # LIMIT 1 — достаточно одной строки: все товары в сравнении из одной категории.
    first = connection.execute(
        "SELECT products.category FROM compare JOIN products ON products.id = compare.product_id "
        "WHERE compare.user_id = ? LIMIT 1",
        (user["id"],),
    ).fetchone()
    if first is not None and first["category"] != product["category"]:
        connection.close()
        raise HTTPException(
            status_code=400,
            detail="Сравнивать можно только товары одной категории. Сейчас в сравнении: "
                   + CATEGORIES[first["category"]] + ". Очистите сравнение, чтобы выбрать другую категорию.",
        )

    connection.execute("INSERT INTO compare (user_id, product_id) VALUES (?, ?)", (user["id"], product_id))
    connection.commit()
    connection.close()
    return {"message": "Товар добавлен в сравнение."}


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
