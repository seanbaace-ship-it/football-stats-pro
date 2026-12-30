# Alertas en vivo por Telegram

Avisan cuando una apuesta en vivo de corners o goles tiene cuota de 1,50 o más y probabilidad calculada de 70 % o más.
Funcionan en Google Apps Script, así que no necesitan el computador prendido. Son **avisos de prueba**: no apuestan y no garantizan nada.

## Instalar (una sola vez)

1. En Telegram, escríbele `hola` a tu bot.
2. Entra a https://script.google.com y crea un **Nuevo proyecto**.
3. Abre [`Codigo.gs`](Codigo.gs), cópialo completo, pégalo en el proyecto (borrando lo que haya) y guarda.
4. En **Configuración del proyecto** (el engranaje), agrega las propiedades del script:
   - `CLAVE_BOT`: la clave que te da BotFather.
   - `CLAVE_FUTBOL`: tu clave de API-Football.
5. Vuelve al código, elige la función `instalar` y toca **Ejecutar**. Acepta los permisos.

Debe llegarte el mensaje "Alertas encendidas en Google".

Para apagarlas, ejecuta la función `apagar`.

**No escribas tus claves dentro del código ni en este repositorio.**
