# Cómo funciona tu tienda, en simple

## 1. Las tres piezas de una página web
- **HTML** es el esqueleto: qué hay en la página (títulos, botones, fotos). Tu archivo es `index.html`.
- **CSS** es la ropa: colores, tamaños, tipo de letra. Tu archivo es `assets/store.css`.
- **JavaScript (JS)** es el cerebro: lo que pasa cuando haces clic (agregar al carrito, buscar). Tu archivo es `assets/store.js`.

## 2. Dónde viven tus datos
Todo tu catálogo está en **un solo archivo**: `data/store.json`. Un JSON es una lista con orden:

```json
{ "name": "Collar luna", "price": 290, "status": "active" }
```

- Cada producto es un bloque `{ ... }` con campos.
- Cambiar un precio es cambiar el número `price`.
- Archivar un producto es cambiar `status` a `"archived"`.

El panel `/admin` hace eso por ti: edita el JSON con botones, sin que tengas que tocar el archivo.

## 3. Cómo llega el sitio al mundo
1. Los archivos viven en **GitHub**, en un repositorio (una carpeta con historial).
2. **GitHub Pages** los publica como página web.
3. **Porkbun** te vendió el nombre (`sweetieandpsycho.shop`) y el **DNS** (la agenda) lo apunta a GitHub.

Cada vez que algo cambia en el repositorio, se hace un **commit** (una foto guardada del cambio). Con el commit, el sitio se actualiza en 1 o 2 minutos.

## 4. Qué pasa cuando alguien visita tu tienda
1. El navegador pide `index.html`.
2. `store.js` pide `store.json` y lee todos los productos.
3. Con esos datos, JS dibuja las tarjetas en pantalla.
4. Al agregar al carrito, JS guarda el carrito en el navegador de esa persona (`localStorage`).

No hay servidor ni base de datos: por eso es rápido y gratis.

## 5. Cómo se hacen los pedidos
- Al pulsar "Agendar pedido", el sitio manda los datos a **Web3Forms**, que te envía el correo.
- Un contador (**Abacus**) da el número consecutivo: S&P♥20001, 20002...
- Si todo falla, la clienta termina el pedido por WhatsApp.

## 6. Qué hace Claude cuando le pides algo
1. Lee el código para ver dónde está lo que quieres cambiar.
2. Edita el archivo (por ejemplo, el precio en `store.json`, o una función en `store.js`).
3. Prueba que no se rompa nada (a veces con un navegador automático).
4. Hace el commit y lo sube a GitHub.

## 7. Palabras que verás
| Palabra | Qué es |
|---|---|
| Repositorio | La carpeta del proyecto con todo su historial |
| Commit | Un cambio guardado, con su nombre |
| Push | Subir cambios a GitHub |
| Token | Una llave que le da permiso al panel de editar tu repositorio |
| API | Una forma en que un programa le pide algo a otro (como Boxful o Web3Forms) |
| Función | Un trozo de código con nombre que hace una tarea |

## 8. Cómo aprender con tu propio proyecto
- Abre `data/store.json` en GitHub y **cambia un precio** (con el lápiz de "Edit"). Haz commit y mira cómo cambia la tienda.
- Busca un texto de la tienda en `index.html` y cámbialo.
- Cuando algo no te cuadre, pregunta "¿qué hace esta línea?".

Para practicar desde cero, **freeCodeCamp** (gratis, en español) tiene un curso de HTML y CSS, y luego uno de JavaScript.
