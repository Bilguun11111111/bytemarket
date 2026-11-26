/*
   index.js — популярные товары на главной странице (index.html).

   Товары приходят с сервера (GET /api/products — сервер берёт их из базы SQLite).
   На главной показываем не все, а шесть популярных — по их номерам (id).
*/

// Номера товаров, которые показываем в блоке «Популярные товары».
const POPULAR_IDS = [1, 3, 5, 9, 10, 13];

const popularList = document.getElementById("popular-list");

/*
   sendRequest и createProductCard — функции из common.js.
   includes проверяет, есть ли номер товара в массиве POPULAR_IDS.
*/
sendRequest("GET", "/api/products")
  .then(function (result) {
    for (let i = 0; i < result.data.length; i++) {
      const product = result.data[i];
      if (POPULAR_IDS.includes(product.id)) {
        popularList.appendChild(createProductCard(product));
      }
    }
  })
  .catch(function () {
    popularList.textContent = "Не удалось загрузить товары. Проверьте, что сервер запущен.";
  });
