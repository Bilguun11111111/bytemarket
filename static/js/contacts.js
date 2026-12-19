/*
   contacts.js — проверка и отправка формы обратной связи (страница contacts.html).

   1. JavaScript проверяет поля и показывает ошибки под каждым полем (как в ПР 2).
      У формы стоит novalidate — встроенные подсказки браузера отключены.
   2. Если всё верно — отправляет сообщение на сервер: POST /api/feedback.
      Сервер ещё раз проверяет данные и сохраняет сообщение в базу (таблица messages).
   3. Если пользователь вошёл, его имя и почта подставляются в форму сами.
*/

const feedbackForm = document.getElementById("feedback-form");
const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const messageInput = document.getElementById("message");
const formResult = document.getElementById("form-result");
const formError = document.getElementById("form-error");


/*
   Показать или убрать ошибку у поля.
   input   — поле формы;
   message — текст ошибки (пустая строка "" — ошибки нет).
   Текст пишется в абзац с id вида "name-error" (id поля + "-error").
   Класс invalid в CSS делает рамку поля красной.
*/
function setError(input, message) {
  const errorElement = document.getElementById(input.id + "-error");
  errorElement.textContent = message;
  input.classList.toggle("invalid", message !== "");
}

/* Функция isEmailValid (проверка почты) находится в common.js. */

/*
   Проверить все поля. Возвращает true, если ошибок нет.
   trim() убирает пробелы по краям, чтобы «   » не считалось заполненным полем.
*/
function validateForm() {
  let isValid = true;

  const name = nameInput.value.trim();
  if (name.length < 2) {
    setError(nameInput, "Введите имя (не меньше 2 букв).");
    isValid = false;
  } else {
    setError(nameInput, "");
  }

  const email = emailInput.value.trim();
  if (email === "") {
    setError(emailInput, "Введите электронную почту.");
    isValid = false;
  } else if (!isEmailValid(email)) {
    setError(emailInput, "Почта введена неверно. Пример: name@mail.ru");
    isValid = false;
  } else {
    setError(emailInput, "");
  }

  const message = messageInput.value.trim();
  if (message.length < 10) {
    setError(messageInput, "Напишите сообщение (не меньше 10 символов).");
    isValid = false;
  } else {
    setError(messageInput, "");
  }

  return isValid;
}


/*
   Отправка формы.
   event.preventDefault() — отменяем перезагрузку страницы.
   Если проверка прошла — отправляем данные на сервер (sendRequest из common.js).
   Сервер ответил успешно — показываем благодарность и очищаем форму (reset);
   сервер вернул ошибку — показываем её текст (result.data.detail).
*/
feedbackForm.addEventListener("submit", function (event) {
  event.preventDefault();
  formResult.classList.add("is-hidden");
  formError.textContent = "";

  if (!validateForm()) {
    return;
  }

  const name = nameInput.value.trim();
  const email = emailInput.value.trim();

  sendRequest("POST", "/api/feedback", {
    name: name,
    email: email,
    message: messageInput.value.trim()
  })
    .then(function (result) {
      if (result.ok) {
        formResult.textContent = "Спасибо, " + name + "! Сообщение сохранено, мы ответим на " +
          email + " в течение рабочего дня.";
        // Если пользователь вошёл, сообщение привязано к аккаунту и видно в личном кабинете.
        if (currentUser !== null) {
          formResult.textContent += " Его можно посмотреть в личном кабинете.";
        }
        formResult.classList.remove("is-hidden");
        feedbackForm.reset();
      } else {
        formError.textContent = errorText(result.data);   // текст ошибки сервера (common.js)
      }
    })
    .catch(function () {
      formError.textContent = "Не удалось отправить сообщение. Проверьте, что сервер запущен.";
    });
});

/*
   Пока пользователь исправляет поле с ошибкой, проверяем форму заново,
   чтобы красная рамка исчезла сразу, как только значение стало правильным.
   Проверяем только если у поля уже есть ошибка (класс invalid).
*/
const fields = [nameInput, emailInput, messageInput];
for (let i = 0; i < fields.length; i++) {
  fields[i].addEventListener("input", function () {
    if (this.classList.contains("invalid")) {
      validateForm();
    }
  });
}


/*
   Если пользователь вошёл (loadCurrentUser из common.js спрашивает сервер /api/me),
   подставляем его имя и почту в форму, чтобы не вводить их заново.
*/
let currentUser = null;
loadCurrentUser(function (user) {
  currentUser = user;
  if (user !== null) {
    nameInput.value = user.name;
    emailInput.value = user.email;
  }
});
