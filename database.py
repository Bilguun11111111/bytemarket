"""
database.py — работа с базой данных SQLite.

SQLite — простая база данных, которая хранится в одном файле (shop.db) рядом с программой.
Отдельный сервер базы данных не нужен: модуль sqlite3 уже встроен в Python.

Здесь:
  get_connection() — подключиться к базе;
  init_db()        — создать таблицы (если их ещё нет) и заполнить товарами при первом запуске.
"""

import json
import os
import sqlite3
from pathlib import Path

# Путь к файлу базы данных.
# ПР 4: путь можно задать переменной окружения DB_PATH (её задаёт Dockerfile: /data/shop.db).
# Папка /data на хостинге — постоянное хранилище: файлы в ней не пропадают при перезапуске контейнера.
# Если DB_PATH не задана (обычный запуск на своём компьютере) — shop.db в той же папке, что и этот файл.
# os.environ.get("ИМЯ", запасное_значение) — прочитать переменную окружения.
DB_FILE = Path(os.environ.get("DB_PATH", Path(__file__).parent / "shop.db"))
DB_FILE.parent.mkdir(parents=True, exist_ok=True)   # создать папку для базы, если её ещё нет


def get_connection():
    """
    Открыть подключение к базе.
    row_factory = sqlite3.Row — строки результата можно читать по имени столбца: row["name"].
    PRAGMA foreign_keys = ON — включить проверку связей между таблицами (внешних ключей).
    """
    connection = sqlite3.connect(DB_FILE)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection



# Таблицы базы данных (язык SQL).
# CREATE TABLE IF NOT EXISTS — создать таблицу, только если её ещё нет.
#   INTEGER PRIMARY KEY AUTOINCREMENT — номер записи, база назначает его сама (1, 2, 3...);
#   TEXT NOT NULL — текст, обязательное поле;
#   UNIQUE — значение не может повторяться (два пользователя с одним логином запрещены);
#   REFERENCES — внешний ключ: ссылка на запись в другой таблице;
#   ON DELETE CASCADE — если удалить пользователя, удалятся и его записи в этой таблице.

CREATE_TABLES_SQL = """
CREATE TABLE IF NOT EXISTS products (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL,
    category    TEXT    NOT NULL,      -- код категории: laptop, monitor... (см. CATEGORIES)
    brand       TEXT    NOT NULL,      -- производитель: Lenovo, ASUS... (для фильтра)
    price       INTEGER NOT NULL,      -- цена в рублях
    image       TEXT    NOT NULL,      -- путь к картинке
    short       TEXT    NOT NULL,      -- короткое описание для карточки
    description TEXT    NOT NULL,      -- подробное описание для страницы товара
    specs       TEXT    NOT NULL       -- характеристики в формате JSON
);

CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    login         TEXT NOT NULL UNIQUE,  -- хранится в нижнем регистре
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,         -- в нижнем регистре, уникальная (индекс ниже)
    phone         TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,       -- хэш пароля (сам пароль не хранится)
    salt          TEXT NOT NULL,       -- «соль» — случайная строка для хэширования
    created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Сессии: кто сейчас вошёл. token хранится в cookie браузера.
CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Список сравнения: пара «пользователь — товар». PRIMARY KEY из двух столбцов
-- не даёт добавить один и тот же товар одному пользователю дважды.
CREATE TABLE IF NOT EXISTS compare (
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id),
    added_at   TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, product_id)
);

-- Сообщения из формы обратной связи.
CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL,
    text       TEXT NOT NULL,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- кто отправил (если вошёл)
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""



# Категории товаров: код категории (хранится в базе) → название для показа на сайте.
# Сравнивать можно только товары одной категории (проверка в main.py).
CATEGORIES = {
    "laptop": "Ноутбуки",
    "pc": "Компьютеры",
    "monitor": "Мониторы",
    "gpu": "Видеокарты",
    "keyboard": "Клавиатуры",
    "mouse": "Мыши",
    "headphones": "Наушники",
    "printer": "Принтеры и МФУ",
}

# Начальные данные: 25 товаров в 8 категориях.
# Список словарей: ключ — название столбца, значение — данные.

PRODUCTS = [
    {
        "id": 1,
        "name": "Ноутбук Lenovo IdeaPad Slim 5 14",
        "category": "laptop",
        "brand": "Lenovo",
        "price": 74990,
        "image": "images/laptop.svg",
        "short": "AMD Ryzen 7, 16 ГБ ОЗУ, SSD 512 ГБ, экран 14\"",
        "description": "Лёгкий ноутбук для учёбы и работы. Хватает для программирования, офисных задач и видеозвонков, батарея держит целый учебный день.",
        "specs": {
            "Процессор": "AMD Ryzen 7 7730U",
            "Оперативная память": "16 ГБ",
            "Накопитель": "SSD 512 ГБ",
            "Экран": "14\", 1920×1200, IPS",
            "Видеокарта": "Встроенная AMD Radeon",
            "Время работы": "до 10 часов",
            "Вес": "1,46 кг",
        },
    },
    {
        "id": 2,
        "name": "Ноутбук ASUS Vivobook 15",
        "category": "laptop",
        "brand": "ASUS",
        "price": 52990,
        "image": "images/laptop-light.svg",
        "short": "Intel Core i5, 8 ГБ ОЗУ, SSD 512 ГБ, экран 15,6\"",
        "description": "Недорогой ноутбук с большим экраном для учёбы, интернета и офисных программ.",
        "specs": {
            "Процессор": "Intel Core i5-1235U",
            "Оперативная память": "8 ГБ",
            "Накопитель": "SSD 512 ГБ",
            "Экран": "15,6\", 1920×1080, IPS",
            "Видеокарта": "Встроенная Intel Iris Xe",
            "Время работы": "до 7 часов",
            "Вес": "1,7 кг",
        },
    },
    {
        "id": 3,
        "name": "Ноутбук MSI Thin GF63",
        "category": "laptop",
        "brand": "MSI",
        "price": 89990,
        "image": "images/laptop-gaming.svg",
        "short": "Intel Core i5, 16 ГБ ОЗУ, RTX 4050, экран 15,6\" 144 Гц",
        "description": "Игровой ноутбук с видеокартой RTX 4050 и быстрым экраном 144 Гц.",
        "specs": {
            "Процессор": "Intel Core i5-12450H",
            "Оперативная память": "16 ГБ",
            "Накопитель": "SSD 512 ГБ",
            "Экран": "15,6\", 1920×1080, 144 Гц",
            "Видеокарта": "NVIDIA RTX 4050",
            "Время работы": "до 5 часов",
            "Вес": "1,86 кг",
        },
    },
    {
        "id": 4,
        "name": "Ноутбук Apple MacBook Air 13 M3",
        "category": "laptop",
        "brand": "Apple",
        "price": 124990,
        "image": "images/laptop-light.svg",
        "short": "Apple M3, 8 ГБ ОЗУ, SSD 256 ГБ, экран 13,6\"",
        "description": "Тонкий и тихий ноутбук без вентилятора с очень долгой работой от батареи.",
        "specs": {
            "Процессор": "Apple M3",
            "Оперативная память": "8 ГБ",
            "Накопитель": "SSD 256 ГБ",
            "Экран": "13,6\", 2560×1664",
            "Видеокарта": "Встроенная Apple M3",
            "Время работы": "до 18 часов",
            "Вес": "1,24 кг",
        },
    },
    {
        "id": 5,
        "name": "Монитор Samsung Odyssey G5 27\"",
        "category": "monitor",
        "brand": "Samsung",
        "price": 27990,
        "image": "images/monitor.svg",
        "short": "2560×1440, 165 Гц, изогнутый VA-экран",
        "description": "Изогнутый игровой монитор с разрешением 2K и частотой 165 Гц.",
        "specs": {
            "Диагональ": "27\"",
            "Разрешение": "2560×1440",
            "Частота": "165 Гц",
            "Тип матрицы": "VA, изогнутая",
        },
    },
    {
        "id": 6,
        "name": "Монитор LG UltraWide 29WQ600",
        "category": "monitor",
        "brand": "LG",
        "price": 21990,
        "image": "images/monitor-wide.svg",
        "short": "Широкоформатный 21:9, 2560×1080, IPS",
        "description": "Широкоформатный монитор 21:9 — удобно держать два окна рядом.",
        "specs": {
            "Диагональ": "29\"",
            "Разрешение": "2560×1080",
            "Частота": "100 Гц",
            "Тип матрицы": "IPS",
        },
    },
    {
        "id": 7,
        "name": "Монитор AOC 24B2XH 24\"",
        "category": "monitor",
        "brand": "AOC",
        "price": 10990,
        "image": "images/monitor.svg",
        "short": "1920×1080, IPS, 75 Гц, для офиса и учёбы",
        "description": "Простой монитор для офиса и учёбы с матрицей IPS.",
        "specs": {
            "Диагональ": "24\"",
            "Разрешение": "1920×1080",
            "Частота": "75 Гц",
            "Тип матрицы": "IPS",
        },
    },
    {
        "id": 8,
        "name": "Системный блок БайтМаркет Office i5",
        "category": "pc",
        "brand": "БайтМаркет",
        "price": 58990,
        "image": "images/pc.svg",
        "short": "Intel Core i5, 16 ГБ ОЗУ, SSD 512 ГБ",
        "description": "Компьютер для офиса и учёбы: быстрый, тихий, с запасом памяти.",
        "specs": {
            "Процессор": "Intel Core i5-12400",
            "Оперативная память": "16 ГБ",
            "Накопитель": "SSD 512 ГБ",
            "Видеокарта": "Встроенная Intel UHD 730",
        },
    },
    {
        "id": 9,
        "name": "Игровой ПК БайтМаркет Gamer R5",
        "category": "pc",
        "brand": "БайтМаркет",
        "price": 99990,
        "image": "images/pc.svg",
        "short": "AMD Ryzen 5, 32 ГБ ОЗУ, RTX 4060, SSD 1 ТБ",
        "description": "Игровой компьютер для современных игр в Full HD на высоких настройках.",
        "specs": {
            "Процессор": "AMD Ryzen 5 7500F",
            "Оперативная память": "32 ГБ",
            "Накопитель": "SSD 1 ТБ",
            "Видеокарта": "NVIDIA RTX 4060",
        },
    },
    {
        "id": 10,
        "name": "Клавиатура Logitech MX Keys S",
        "category": "keyboard",
        "brand": "Logitech",
        "price": 12990,
        "image": "images/keyboard.svg",
        "short": "Беспроводная, подсветка, до 3 устройств",
        "description": "Беспроводная клавиатура с подсветкой, подключается сразу к трём устройствам.",
        "specs": {
            "Подключение": "Bluetooth, радиоканал",
            "Подсветка": "Есть",
            "Тип": "Мембранная, низкий профиль",
        },
    },
    {
        "id": 11,
        "name": "Клавиатура Red Square Keyrox TKL",
        "category": "keyboard",
        "brand": "Red Square",
        "price": 5490,
        "image": "images/keyboard.svg",
        "short": "Механическая, без цифрового блока",
        "description": "Механическая клавиатура без цифрового блока — больше места для мыши.",
        "specs": {
            "Подключение": "Проводное, USB",
            "Подсветка": "RGB",
            "Тип": "Механическая",
        },
    },
    {
        "id": 12,
        "name": "Мышь Logitech G305",
        "category": "mouse",
        "brand": "Logitech",
        "price": 3990,
        "image": "images/mouse.svg",
        "short": "Беспроводная игровая, 12 000 dpi",
        "description": "Лёгкая беспроводная игровая мышь, работает до 250 часов от одной батарейки.",
        "specs": {
            "Подключение": "Радиоканал",
            "Разрешение сенсора": "12 000 dpi",
            "Вес": "99 г",
        },
    },
    {
        "id": 13,
        "name": "Наушники HyperX Cloud II",
        "category": "headphones",
        "brand": "HyperX",
        "price": 8990,
        "image": "images/headphones.svg",
        "short": "Проводные, с микрофоном, звук 7.1",
        "description": "Проводные игровые наушники с микрофоном и объёмным звуком 7.1.",
        "specs": {
            "Подключение": "Проводное, USB и 3,5 мм",
            "Микрофон": "Есть, съёмный",
            "Вес": "320 г",
        },
    },
    {
        "id": 14,
        "name": "МФУ HP LaserJet M141w",
        "category": "printer",
        "brand": "HP",
        "price": 17990,
        "image": "images/printer.svg",
        "short": "Лазерное, печать/скан/копия, Wi-Fi",
        "description": "Лазерное МФУ: печатает, сканирует и копирует, подключается по Wi-Fi.",
        "specs": {
            "Функции": "Печать, сканирование, копирование",
            "Подключение": "Wi-Fi, USB",
            "Скорость печати": "20 стр/мин",
        },
    },
    {
        "id": 15,
        "name": "Мини-ПК ASUS NUC 14 Pro",
        "category": "pc",
        "brand": "ASUS",
        "price": 54990,
        "image": "images/pc.svg",
        "short": "Intel Core Ultra 5, 16 ГБ ОЗУ, SSD 512 ГБ",
        "description": "Компактный компьютер размером с книгу: крепится за монитором, тихий и экономичный. Подходит для офиса и учёбы.",
        "specs": {
            "Процессор": "Intel Core Ultra 5 125H",
            "Оперативная память": "16 ГБ DDR5",
            "Накопитель": "SSD 512 ГБ",
            "Видеокарта": "Встроенная Intel Arc",
        },
    },
    {
        "id": 16,
        "name": "Клавиатура A4Tech Bloody B820R",
        "category": "keyboard",
        "brand": "A4Tech",
        "price": 4290,
        "image": "images/keyboard.svg",
        "short": "Механическая, проводная, RGB-подсветка",
        "description": "Недорогая механическая клавиатура для игр с подсветкой каждой клавиши.",
        "specs": {
            "Подключение": "Проводное, USB",
            "Подсветка": "RGB",
            "Тип": "Механическая",
        },
    },
    {
        "id": 17,
        "name": "Мышь Logitech MX Master 3S",
        "category": "mouse",
        "brand": "Logitech",
        "price": 9990,
        "image": "images/mouse.svg",
        "short": "Беспроводная, тихие клики, для работы",
        "description": "Эргономичная беспроводная мышь для работы: колесо с быстрой прокруткой, тихие кнопки, подключение к трём устройствам.",
        "specs": {
            "Подключение": "Беспроводное, Bluetooth и радио",
            "Разрешение сенсора": "8000 dpi",
            "Вес": "141 г",
        },
    },
    {
        "id": 18,
        "name": "Мышь Razer DeathAdder Essential",
        "category": "mouse",
        "brand": "Razer",
        "price": 2490,
        "image": "images/mouse.svg",
        "short": "Проводная игровая, 6400 dpi",
        "description": "Простая игровая мышь с удобной формой под правую руку.",
        "specs": {
            "Подключение": "Проводное, USB",
            "Разрешение сенсора": "6400 dpi",
            "Вес": "96 г",
        },
    },
    {
        "id": 19,
        "name": "Наушники Sony WH-1000XM5",
        "category": "headphones",
        "brand": "Sony",
        "price": 32990,
        "image": "images/headphones.svg",
        "short": "Беспроводные, шумоподавление",
        "description": "Беспроводные наушники с активным шумоподавлением и временем работы до 30 часов.",
        "specs": {
            "Подключение": "Беспроводное, Bluetooth",
            "Микрофон": "Есть, встроенный",
            "Вес": "250 г",
        },
    },
    {
        "id": 20,
        "name": "Наушники JBL Tune 520BT",
        "category": "headphones",
        "brand": "JBL",
        "price": 4490,
        "image": "images/headphones.svg",
        "short": "Беспроводные, до 57 часов работы",
        "description": "Лёгкие беспроводные наушники на каждый день с долгой работой от батареи.",
        "specs": {
            "Подключение": "Беспроводное, Bluetooth",
            "Микрофон": "Есть, встроенный",
            "Вес": "157 г",
        },
    },
    {
        "id": 21,
        "name": "МФУ Canon PIXMA G3410",
        "category": "printer",
        "brand": "Canon",
        "price": 15990,
        "image": "images/printer.svg",
        "short": "Струйное, цветное, печать/скан/копия",
        "description": "Цветное струйное МФУ с ёмкостями для чернил: дешёвая печать фотографий и документов, подключение по Wi-Fi.",
        "specs": {
            "Функции": "Печать, сканирование, копирование",
            "Подключение": "Wi-Fi, USB",
            "Скорость печати": "9 стр./мин",
        },
    },
    {
        "id": 22,
        "name": "Принтер Pantum P2500W",
        "category": "printer",
        "brand": "Pantum",
        "price": 8990,
        "image": "images/printer.svg",
        "short": "Лазерный, чёрно-белый, Wi-Fi",
        "description": "Простой лазерный принтер для дома и учёбы: быстро печатает чёрно-белые документы.",
        "specs": {
            "Функции": "Печать",
            "Подключение": "Wi-Fi, USB",
            "Скорость печати": "22 стр./мин",
        },
    },
    {
        "id": 23,
        "name": "Видеокарта MSI GeForce RTX 4060 Ventus 2X",
        "category": "gpu",
        "brand": "MSI",
        "price": 32990,
        "image": "images/gpu.svg",
        "short": "8 ГБ GDDR6, для игр в Full HD",
        "description": "Видеокарта для игр в разрешении Full HD на высоких настройках, тихая и экономичная.",
        "specs": {
            "Графический процессор": "NVIDIA GeForce RTX 4060",
            "Видеопамять": "8 ГБ GDDR6",
            "Длина": "199 мм",
            "Рекомендуемый блок питания": "550 Вт",
        },
    },
    {
        "id": 24,
        "name": "Видеокарта Palit GeForce RTX 4070 Super Dual",
        "category": "gpu",
        "brand": "Palit",
        "price": 64990,
        "image": "images/gpu.svg",
        "short": "12 ГБ GDDR6X, для игр в 2K",
        "description": "Мощная видеокарта для игр в разрешении 2K и работы с графикой и видео.",
        "specs": {
            "Графический процессор": "NVIDIA GeForce RTX 4070 Super",
            "Видеопамять": "12 ГБ GDDR6X",
            "Длина": "269 мм",
            "Рекомендуемый блок питания": "650 Вт",
        },
    },
    {
        "id": 25,
        "name": "Видеокарта Sapphire Radeon RX 7600 Pulse",
        "category": "gpu",
        "brand": "Sapphire",
        "price": 28990,
        "image": "images/gpu.svg",
        "short": "8 ГБ GDDR6, для игр в Full HD",
        "description": "Видеокарта AMD для игр в Full HD — хорошее соотношение цены и производительности.",
        "specs": {
            "Графический процессор": "AMD Radeon RX 7600",
            "Видеопамять": "8 ГБ GDDR6",
            "Длина": "240 мм",
            "Рекомендуемый блок питания": "550 Вт",
        },
    },
]


def init_db():
    """
    Создать таблицы и, если таблица товаров пустая, заполнить её.
    Вызывается один раз при запуске сервера (см. main.py).
    """
    connection = get_connection()
    connection.executescript(CREATE_TABLES_SQL)

    # Сколько товаров уже есть? fetchone() — взять одну строку результата.
    # Проверка: база могла остаться от старой версии проекта, где у товаров не было столбца brand.
    # PRAGMA table_info(products) — список столбцов таблицы.
    columns = [row["name"] for row in connection.execute("PRAGMA table_info(products)")]
    if "brand" not in columns:
        connection.close()
        raise SystemExit("База данных от старой версии. Остановите сервер, удалите файл shop.db и запустите снова.")

    # Почта у каждого пользователя своя: уникальный индекс не даст базе сохранить вторую такую же.
    # (Почта хранится в нижнем регистре, поэтому Ivan@Mail.ru и ivan@mail.ru — одна и та же почта.)
    try:
        connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(email)")
    except sqlite3.IntegrityError:
        connection.close()
        raise SystemExit("В базе есть пользователи с одинаковой почтой. Остановите сервер, удалите shop.db и запустите снова.")

    count = connection.execute("SELECT COUNT(*) FROM products").fetchone()[0]
    if count == 0:
        for product in PRODUCTS:
            # Знаки ? — параметры запроса. Значения подставляет сама база,
            # это защищает от SQL-инъекций (нельзя «подсунуть» свой SQL-код в данные).
            # json.dumps превращает словарь характеристик в строку JSON для хранения.
            connection.execute(
                "INSERT INTO products (id, name, category, brand, price, image, short, description, specs) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    product["id"], product["name"], product["category"], product["brand"], product["price"],
                    product["image"], product["short"], product["description"],
                    json.dumps(product["specs"], ensure_ascii=False),
                ),
            )
        print("База данных заполнена товарами:", len(PRODUCTS))

    connection.commit()   # сохранить изменения в файл
    connection.close()
