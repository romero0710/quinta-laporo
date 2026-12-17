# Clientes de la agencia

Cada quinta que usa el bot tiene su carpeta acá y corre **su propia copia** del servidor
(una app aparte en Easypanel, con sus datos y su panel). El código es el mismo para todos.

```
clientes/
  laporo/       ← Quinta La Poro (la nuestra, la que viene por defecto)
    config.js   ← precios, capacidad, horarios, fiestas, descuentos, nombre y quién atiende
    prompt.js   ← lo que sabe y cómo habla el bot de esa quinta
    public/     ← fotos y videos de la web (La Poro usa public/ de la raíz)
```

## Web pública
Es una sola plantilla para todos (`lib/web.js`, `public/web.css`, `public/web.js`). Lo propio de cada casa va en
`config.js`, dentro de `web`: colores, frase de portada, textos, fotos, videos (con `poster`, una foto del video),
`incluye` (tarjetas con dibujito, ver `lib/iconos.js`), `comodidades` (pestañas con `foto`), reglas, ubicación y redes.
Precios, capacidad, horarios, seña, depósito y fechas ocupadas salen solos de "Mi alojamiento" y de las reservas,
así que no hay que tocar la web cuando cambian. La calculadora usa `/api/calendario?mes=AAAA-MM` y `/api/disponibilidad`.
Si un cliente no tiene `web` en su config, su copia muestra solo el panel.
Google Search Console: el sitio se agrega como "Prefijo de la URL" en la cuenta de Google de la agencia y se verifica con
`web.googleVerificacion` (la etiqueta meta de Google; es la misma para todos los sitios de esa cuenta).

## Sumar un cliente nuevo
1. Copiar `clientes/laporo/` a `clientes/<id>/` y cambiar `config.js` y `prompt.js` con los datos del cliente.
2. En Easypanel, crear una app nueva desde este repo con sus propias variables:
   - `CLIENTE=<id>`, `ADMIN_PASSWORD`, `ANTHROPIC_API_KEY`
   - `WHATSAPP_APP_SECRET` y `WHATSAPP_VERIFY_TOKEN` (los mismos de la app de Meta: la firma es de la app)
   - `META_PAGE_TOKEN` (token de la página del cliente, sacado con el usuario del sistema) y `META_APP_ID`
   - WhatsApp, si tiene: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`
   - `LAUTI_WHATSAPP`: el número que recibe los avisos de reserva de ese cliente
3. En la app de **Quinta La Poro** (la que recibe los webhooks de Meta), agregar a `REENVIOS` los ids del cliente
   apuntando a su app: `REENVIOS=idPagina=https://cliente.dominio,idInstagram=https://cliente.dominio`
   (y el id del número de WhatsApp si tiene). Separar varios con coma.
4. Recién ahí suscribir la página/Instagram del cliente a la app en Meta for Developers.

Cada copia solo atiende sus propias cuentas (las averigua con su `META_PAGE_TOKEN`) e ignora el resto.

Guía paso a paso del primer cliente (Quinta Mon Ami), con tokens, Easypanel y suscripción de webhooks:
la carpeta compartida del proyecto, `agencia/clientes/monami-activacion.md`.

## Lo que edita el dueño ("Mi alojamiento")
Precios, capacidad, horarios, reglas, preguntas frecuentes y feriados se editan desde el panel y se guardan en
`data/alojamiento.json` de cada copia: pisan lo de `config.js`. En `config.js` van los valores de fábrica, y los textos
de la casa en `casa: { incluye, mascotas, fumar, reglas, traer, reserva }`. Si `prompt.js` exporta una función, recibe
esos datos y los usa directo (como La Poro); si exporta un texto fijo, el bot agrega al final lo que el dueño cambió.

## Avisos por mail (opcional)
Si el dueño no usa WhatsApp (o como respaldo), el bot le manda cada aviso por mail. Variables de la app del cliente:
`AVISOS_EMAIL` (destinatario/s, separados por coma), `SMTP_HOST`, `SMTP_PORT` (465), `SMTP_USER`, `SMTP_PASS`, `AVISOS_DE` (remitente).
- Resend: `SMTP_HOST=smtp.resend.com`, `SMTP_USER=resend`, `SMTP_PASS` = la API key, `AVISOS_DE=avisos@larom.cloud` (dominio verificado en Resend).
- Gmail: `SMTP_HOST=smtp.gmail.com`, `SMTP_USER` = la cuenta, `SMTP_PASS` = contraseña de aplicación.
Con `AVISOS_WHATSAPP=no` se dejan de mandar por WhatsApp. Siempre quedan en la pestaña Avisos del panel.
