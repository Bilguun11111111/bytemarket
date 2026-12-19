/*
   auth.js — страница profile.html: вход, регистрация, личный кабинет, выход (ПР 3).

   Как это работает:
   - формы отправляются на сервер (FastAPI, main.py) функцией sendRequest из common.js:
       POST /api/login     — вход по логину и паролю;
       POST /api/register  — регистрация нового пользователя;
       POST /api/logout    — выход в этом браузере;
       POST /api/logout-all — выход на всех устройствах;
       POST /api/password  — смена пароля (старые сессии на других устройствах перестают работать);
       GET  /api/me        — кто сейчас вошёл;
       GET  /api/my-messages — мои сообщения из формы контактов;
       POST /api/compare-merge — перенос гостевого сравнения в аккаунт после входа.
   - сервер хранит пользователей в базе SQLite, пароль — только в виде хэша с солью;
   - после входа сервер ставит браузеру cookie с номером сессии, и дальше узнаёт пользователя по ней.

   Пока никто не вошёл — видна карточка «Вход / Регистрация», после входа — личный кабинет.
*/

const authForms = document.getElementById("auth-forms");
const account = document.getElementById("account");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const tabLogin = document.getElementById("tab-login");
const tabRegister = document.getElementById("tab-register");
const authTitle = document.getElementById("auth-title");
const loginError = document.getElementById("login-error");
const registerError = document.getElementById("register-error");


/* =================== ПЕРЕКЛЮЧЕНИЕ «ВХОД / РЕГИСТРАЦИЯ» (как в ПР 2) =================== */

/*
   Показать нужную вкладку.
   tab — строка "login" (вход) или "register" (регистрация).
   classList.toggle(класс, условие) добавляет класс, если условие true, и убирает, если false.
*/
function showTab(tab) {
  const isLogin = (tab === "login");

  // Формы: одну показываем, другую прячем
  loginForm.classList.toggle("is-hidden", !isLogin);
  registerForm.classList.toggle("is-hidden", isLogin);

  // Вкладки: выбранная получает класс active (градиент)
  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);

  // aria-pressed — для экранных дикторов: какая вкладка нажата
  tabLogin.setAttribute("aria-pressed", isLogin);
  tabRegister.setAttribute("aria-pressed", !isLogin);

  // Заголовок страницы и вкладки браузера
  if (isLogin) {
    authTitle.textContent = "Вход";
    document.title = "Вход — БайтМаркет";
  } else {
    authTitle.textContent = "Регистрация";
    document.title = "Регистрация — БайтМаркет";
  }
}

tabLogin.addEventListener("click", function () {
  showTab("login");
});

tabRegister.addEventListener("click", function () {
  showTab("register");
});

/*
   Ссылки-кнопки под формами («Зарегистрироваться», «Войти»).
   У каждой есть атрибут data-tab с названием вкладки; dataset.tab читает его значение.
*/
const switchButtons = document.querySelectorAll(".link-button");
for (let i = 0; i < switchButtons.length; i++) {
  switchButtons[i].addEventListener("click", function () {
    showTab(this.dataset.tab);   // this — нажатая кнопка
  });
}


/* =================== ЛИЧНЫЙ КАБИНЕТ =================== */

/*
   Показать личный кабинет вошедшего пользователя.
   user — объект от сервера: { id, login, name, email, phone }.
*/
function showAccount(user) {
  authForms.classList.add("is-hidden");
  account.classList.remove("is-hidden");
  authTitle.textContent = "Личный кабинет";
  document.title = "Личный кабинет — БайтМаркет";

  document.getElementById("account-name").textContent = user.name;
  document.getElementById("account-login").textContent = user.login;
  document.getElementById("account-email").textContent = user.email;
  if (user.phone === "") {
    document.getElementById("account-phone").textContent = "не указан";
  } else {
    document.getElementById("account-phone").textContent = user.phone;
  }

  showUserInMenu(user);        // имя пользователя в меню (common.js)
  updateCompareCount(user);    // счётчик сравнения в меню (common.js)
  showAccountCompare();
  showMyMessages();
}

/* Показать формы входа (после выхода или если никто не вошёл). */
function showForms() {
  account.classList.add("is-hidden");
  authForms.classList.remove("is-hidden");
  showUserInMenu(null);
  updateCompareCount(null);    // у гостя — сколько товаров в сравнении в браузере
  // Если страницу открыли по адресу profile.html#register — сразу регистрация.
  // window.location.hash — часть адреса после «#».
  if (window.location.hash === "#register") {
    showTab("register");
  } else {
    showTab("login");
  }
}

/*
   Список «Мои товары в сравнении»: запрос GET /api/compare.
   Для каждого товара создаём пункт <li><a href="product.html?id=..">Название</a> — цена</li>.
*/
function showAccountCompare() {
  const list = document.getElementById("account-compare");
  list.innerHTML = "";

  sendRequest("GET", "/api/compare").then(function (result) {
    if (!result.ok || !Array.isArray(result.data) || result.data.length === 0) {
      const item = document.createElement("li");
      item.textContent = "Пока пусто — добавьте товары на их страницах.";
      list.appendChild(item);
      return;
    }
    for (let i = 0; i < result.data.length; i++) {
      const product = result.data[i];
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = "product.html?id=" + product.id;
      link.textContent = product.name;
      item.appendChild(link);
      item.appendChild(document.createTextNode(" — " + formatPrice(product.price)));
      list.appendChild(item);
    }
  });
}


/*
   «Мои сообщения»: GET /api/my-messages — сообщения из формы контактов, отправленные из аккаунта.
   created_at — дата из базы вида "2026-12-12 07:53:00" по Гринвичу (UTC, так её пишет SQLite).
   new Date("2026-12-12T07:53:00Z") — дата JavaScript («Z» значит UTC); toLocaleString показывает её
   по-русски и по времени компьютера пользователя (для Москвы это 10:53).
*/
function showMyMessages() {
  const list = document.getElementById("account-messages");
  list.innerHTML = "";
  sendRequest("GET", "/api/my-messages").then(function (result) {
    if (!result.ok || !Array.isArray(result.data) || result.data.length === 0) {
      const item = document.createElement("li");
      item.textContent = "Сообщений пока нет. Написать можно на странице «Контакты».";
      list.appendChild(item);
      return;
    }
    for (let i = 0; i < result.data.length; i++) {
      const message = result.data[i];
      const item = document.createElement("li");
      const date = document.createElement("span");
      date.className = "message-date";
      const sentAt = new Date(message.created_at.replace(" ", "T") + "Z");
      date.textContent = sentAt.toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" }) + " — ";
      item.appendChild(date);
      item.appendChild(document.createTextNode(message.text));
      list.appendChild(item);
    }
  });
}

/*
   После входа или регистрации переносим гостевое сравнение (из браузера) в аккаунт:
   POST /api/compare-merge с номерами товаров. Сервер добавляет их с теми же проверками
   (не больше 3, одна категория). Потом очищаем список в браузере и показываем кабинет.
*/
function enterAccount(user) {
  const guestList = getGuestCompare();
  if (guestList.length === 0) {
    showAccount(user);
    return;
  }
  const ids = [];
  for (let i = 0; i < guestList.length; i++) {
    ids.push(guestList[i].id);
  }
  sendRequest("POST", "/api/compare-merge", { ids: ids }).then(function (result) {
    if (result.ok) {
      saveGuestCompare([]);
    }
    showAccount(user);
  });
}


/* =================== ВХОД =================== */
/*
   event.preventDefault() — не перезагружать страницу; данные отправляем сами.
   Сервер отвечает:
     200 — вход выполнен, в result.data данные пользователя → показываем кабинет;
     401 — «Неверный логин или пароль» (текст в result.data.detail).
*/
loginForm.addEventListener("submit", function (event) {
  event.preventDefault();
  loginError.textContent = "";

  const login = document.getElementById("login-login").value.trim();
  const password = document.getElementById("login-password").value;
  if (login === "" || password === "") {
    loginError.textContent = "Введите логин и пароль.";
    return;
  }

  sendRequest("POST", "/api/login", { login: login, password: password }).then(function (result) {
    if (result.ok) {
      loginForm.reset();
      enterAccount(result.data);
    } else {
      loginError.textContent = errorText(result.data);
    }
  });
});


/* =================== РЕГИСТРАЦИЯ =================== */
/*
   Совпадение паролей проверяем здесь, в браузере (на сервер отправляется только один пароль).
   Остальное (длина логина и пароля, формат почты, занят ли логин) проверяет сервер
   и присылает текст ошибки — показываем его под формой.
*/
registerForm.addEventListener("submit", function (event) {
  event.preventDefault();
  registerError.textContent = "";

  const password = document.getElementById("reg-password").value;
  const password2 = document.getElementById("reg-password2").value;
  if (password !== password2) {
    registerError.textContent = "Пароли не совпадают.";
    return;
  }

  // Объект с данными формы — сервер ждёт именно эти поля (модель RegisterData в main.py)
  const data = {
    login: document.getElementById("reg-login").value.trim(),
    name: document.getElementById("reg-name").value.trim(),
    email: document.getElementById("reg-email").value.trim(),
    phone: document.getElementById("reg-phone").value.trim(),
    password: password
  };

  sendRequest("POST", "/api/register", data).then(function (result) {
    if (result.ok) {
      registerForm.reset();
      enterAccount(result.data);   // после регистрации сервер сразу выполняет вход
    } else {
      registerError.textContent = errorText(result.data);
    }
  });
});


/* =================== СМЕНА ПАРОЛЯ =================== */
/*
   POST /api/password: сервер проверяет текущий пароль, сохраняет хэш нового
   и удаляет все сессии пользователя — на других устройствах нужно будет войти заново.
   В этом браузере сервер сразу ставит новую сессию, поэтому пользователь остаётся в кабинете.
*/
const passwordForm = document.getElementById("password-form");
const passwordError = document.getElementById("password-error");
const passwordResult = document.getElementById("password-result");

passwordForm.addEventListener("submit", function (event) {
  event.preventDefault();
  passwordError.textContent = "";
  passwordResult.textContent = "";

  const oldPassword = document.getElementById("old-password").value;
  const newPassword = document.getElementById("new-password").value;
  const newPassword2 = document.getElementById("new-password2").value;
  if (oldPassword === "" || newPassword === "") {
    passwordError.textContent = "Заполните все поля.";
    return;
  }
  if (newPassword !== newPassword2) {
    passwordError.textContent = "Новые пароли не совпадают.";
    return;
  }

  sendRequest("POST", "/api/password", { old_password: oldPassword, new_password: newPassword })
    .then(function (result) {
      if (result.ok) {
        passwordForm.reset();
        passwordResult.textContent = result.data.message;
      } else {
        passwordError.textContent = errorText(result.data);
      }
    });
});


/* =================== ВЫХОД =================== */
/*
   «Выйти» — только в этом браузере (POST /api/logout удаляет сессию этого браузера).
   «Выйти на всех устройствах» — POST /api/logout-all удаляет все сессии пользователя.
*/
document.getElementById("logout").addEventListener("click", function () {
  sendRequest("POST", "/api/logout").then(function () {
    showForms();
  });
});

document.getElementById("logout-all").addEventListener("click", function () {
  sendRequest("POST", "/api/logout-all").then(function () {
    showForms();
  });
});


/* =================== ПРИ ОТКРЫТИИ СТРАНИЦЫ =================== */
/*
   Спрашиваем сервер, вошёл ли пользователь (loadCurrentUser из common.js → GET /api/me).
   Вошёл — показываем кабинет, нет — формы входа и регистрации.
*/
loadCurrentUser(function (user) {
  if (user !== null) {
    showAccount(user);
  } else {
    showForms();
  }
});
