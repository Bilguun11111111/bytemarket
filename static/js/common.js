/*
   common.js — общий скрипт, подключён на всех страницах (ПР 3).

   Что здесь есть:
   1. sendRequest — отправка запросов к СВОЕМУ серверу (FastAPI, файл main.py) через fetch.
   2. Текущий пользователь: кто вошёл (запрос /api/me) — его имя показывается в меню.
   3. Счётчик товаров в сравнении в меню (список сравнения хранится в базе на сервере).
   4. Курс валют из внешнего API ЦБ РФ (как в ПР 2).
   5. Общие функции: цена «74 990 ₽», карточка товара, проверка почты.

   В ПР 2 данные товаров лежали в products.js, а сравнение — в localStorage браузера.
   Теперь всё это хранится в базе данных SQLite на сервере, а страницы получают данные запросами.
*/


/* ===================== 1. ЗАПРОСЫ К СВОЕМУ СЕРВЕРУ ===================== */

/*
   Отправить запрос к серверу и получить ответ.
     method — GET (получить), POST (отправить), DELETE (удалить);
     url    — адрес, например "/api/products" (адрес без домена — тот же сервер, что и страница);
     data   — данные для отправки (объект JavaScript) или undefined, если отправлять нечего.

   JSON.stringify превращает объект в строку JSON; заголовок Content-Type сообщает серверу,
   что в запросе JSON. Cookie с номером сессии браузер добавляет к запросу сам.

   Функция возвращает Promise (обещание результата), который даёт объект:
     ok     — true, если сервер ответил успешно (код 200–299);
     status — код ответа: 200 — успешно, 400 — неверные данные, 401 — не вошёл, 404 — не найдено;
     data   — ответ сервера (объект). При ошибке в data.detail — текст ошибки от сервера.
*/
function sendRequest(method, url, data) {
  const options = {
    method: method,
    headers: { "Content-Type": "application/json" }
  };
  if (data !== undefined) {
    options.body = JSON.stringify(data);
  }
  return fetch(url, options).then(function (response) {
    return response.json().then(function (body) {
      return { ok: response.ok, status: response.status, data: body };
    });
  });
}


/* ===================== 2. ТЕКУЩИЙ ПОЛЬЗОВАТЕЛЬ ===================== */

/*
   Узнать, кто вошёл. Сервер по cookie находит сессию и возвращает данные пользователя.
   Если никто не вошёл, сервер отвечает null — тогда в callback тоже передаётся null.
*/
function loadCurrentUser(callback) {
  sendRequest("GET", "/api/me").then(function (result) {
    if (result.ok && result.data !== null) {
      callback(result.data);
    } else {
      callback(null);
    }
  });
}

/*
   Пункт меню «Войти» (<a id="profile-link">): если пользователь вошёл,
   показываем вместо «Войти» его имя — по клику откроется личный кабинет.
*/
function showUserInMenu(user) {
  const link = document.getElementById("profile-link");
  if (link === null) {
    return;
  }
  if (user !== null) {
    link.textContent = user.name;
  } else {
    link.textContent = "Войти";
  }
}


/* ===================== 3. СЧЁТЧИК СРАВНЕНИЯ В МЕНЮ ===================== */

/*
   Количество товаров в сравнении. Список хранится на сервере у каждого пользователя,
   поэтому запрашиваем его (/api/compare) и пишем длину списка в <span id="compare-count">.
   Если список пуст — счётчик пустой (CSS прячет его через :empty).
   Вызывается только для вошедшего пользователя (у гостя списка сравнения нет).
*/
function updateCompareCount() {
  const badge = document.getElementById("compare-count");
  if (badge === null) {
    return;
  }
  sendRequest("GET", "/api/compare").then(function (result) {
    if (result.ok && result.data.length > 0) {
      badge.textContent = result.data.length;
    } else {
      badge.textContent = "";
    }
  });
}


/* ===================== 4. КУРС ВАЛЮТ (fetch + внешний API ЦБ РФ) ===================== */

/*
   Внешний API — сервис Центробанка РФ (через сайт cbr-xml-daily.ru).
   По этому адресу он отдаёт курсы валют на сегодня в формате JSON.
*/
const RATES_URL = "https://www.cbr-xml-daily.ru/daily_json.js";

/*
   Загрузить курсы валют и передать их в функцию callback.

   fetch(адрес) — отправляет запрос по сети и НЕ ждёт ответа на месте:
   страница продолжает работать, а ответ обрабатывается позже в .then(...).
     1-й .then — ответ пришёл; response.json() превращает текст ответа в объект JavaScript;
     2-й .then — данные готовы: достаём курсы доллара и евро;
     .catch    — сработает при любой ошибке (нет интернета, сервис недоступен).

   В ответе курс записан так: data.Valute.USD.Value — сколько рублей стоит Nominal долларов.
   Для доллара и евро Nominal = 1, но делим на него для надёжности.

   callback — функция, которую передаёт страница: она решает, где и как показать курс.
   Если загрузить не удалось, в callback передаётся null.
*/
function loadRates(callback) {
  fetch(RATES_URL)
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      const usd = data.Valute.USD.Value / data.Valute.USD.Nominal;
      const eur = data.Valute.EUR.Value / data.Valute.EUR.Nominal;
      callback({ usd: usd, eur: eur });
    })
    .catch(function (error) {
      console.log("Не удалось загрузить курс валют:", error);
      callback(null);
    });
}

/*
   Записать число по-русски: два знака после запятой и запятая вместо точки.
   toFixed(2) — округление до двух знаков (81.2537 → "81.25"),
   replace(".", ",") — замена точки на запятую ("81,25").
*/
function formatRate(value) {
  return value.toFixed(2).replace(".", ",");
}

/* Показать курс в подвале, в элементе <p id="rates">. */
function showRatesInFooter(rates) {
  const element = document.getElementById("rates");
  if (element === null) {
    return;
  }
  if (rates === null) {
    element.textContent = "Курс ЦБ РФ сейчас недоступен.";
    return;
  }
  element.textContent = "Курс ЦБ РФ: 1 $ = " + formatRate(rates.usd) + " ₽, 1 € = " + formatRate(rates.eur) + " ₽";
}


/*
   Простая проверка почты: есть «@», после неё есть точка, нет пробелов.
   indexOf возвращает позицию символа в строке (или -1, если символа нет).
   Используется в форме обратной связи (contacts.js).
*/
function isEmailValid(email) {
  const atPosition = email.indexOf("@");
  const dotPosition = email.lastIndexOf(".");
  return atPosition > 0 && dotPosition > atPosition + 1 && dotPosition < email.length - 1
    && !email.includes(" ");
}



/* ===================== 5. ОБЩИЕ ФУНКЦИИ ===================== */

/*
   Цена по-русски: 74990 → «74 990 ₽».
   toLocaleString("ru-RU") ставит пробелы между разрядами по русским правилам.
*/
function formatPrice(price) {
  return price.toLocaleString("ru-RU") + " ₽";
}

/*
   Создать карточку товара (как в разметке ПР 1, но теперь из данных сервера):
   <article class="card" data-id=".." data-category=".." data-brand=".." data-price="..">
     <img> <h3>Название</h3> <p>Короткое описание</p> <p class="price">Цена</p> <a>Подробнее</a>
   </article>
   createElement создаёт тег, appendChild вставляет его внутрь другого.
   dataset.category = ... создаёт атрибут data-category — по нему каталог фильтрует товары.
*/
function createProductCard(product) {
  const card = document.createElement("article");
  card.className = "card";
  card.dataset.id = product.id;
  card.dataset.category = product.category;
  card.dataset.brand = product.brand;
  card.dataset.price = product.price;

  const image = document.createElement("img");
  image.src = product.image;
  image.alt = product.name;
  image.width = 400;
  image.height = 300;

  const title = document.createElement("h3");
  title.textContent = product.name;

  const short = document.createElement("p");
  short.textContent = product.short;

  const price = document.createElement("p");
  price.className = "price";
  price.textContent = formatPrice(product.price);

  const link = document.createElement("a");
  link.className = "button";
  link.href = "product.html?id=" + product.id;
  link.textContent = "Подробнее";

  card.appendChild(image);
  card.appendChild(title);
  card.appendChild(short);
  card.appendChild(price);
  card.appendChild(link);
  return card;
}

/*
   Простая проверка почты: есть «@», после неё есть точка, нет пробелов.
   indexOf возвращает позицию символа в строке (или -1, если символа нет).
   Такая же проверка есть и на сервере (main.py) — сервер не доверяет браузеру.
*/
function isEmailValid(email) {
  const atPosition = email.indexOf("@");
  const dotPosition = email.lastIndexOf(".");
  return atPosition > 0 && dotPosition > atPosition + 1 && dotPosition < email.length - 1
    && !email.includes(" ");
}


/* ===================== ЗАПУСК ===================== */

/*
   Скрипты подключены в конце <body>, поэтому к этому моменту
   вся разметка страницы уже загружена, и элементы можно искать по id.
*/
/*
   Сначала узнаём, кто вошёл: показываем имя в меню и, если пользователь вошёл,
   загружаем счётчик сравнения.
*/
loadCurrentUser(function (user) {
  showUserInMenu(user);
  if (user !== null) {
    updateCompareCount();
  }
});
loadRates(showRatesInFooter);
