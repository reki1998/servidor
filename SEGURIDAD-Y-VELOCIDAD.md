# Seguridad y velocidad — checklist para Cicatriz Roja

Sitio estático (HTML/CSS/JS) que se sube a GitHub. Este checklist prioriza Cloudflare (DNS, cache, WAF, DDoS) y deja todo listo para copiar.

## 0. Antes de empezar
- [ ] Dominio propio (ej. `cicatrizroja.com`). Sin dominio, usá el subdominio de Cloudflare Pages y salte el paso de DNS.
- [ ] Cuenta en Cloudflare (gratis alcanza para empezar).
- [ ] Repositorio en GitHub con el sitio.

## 1. DNS en Cloudflare (protección DDoS + aceleración)
1. En Cloudflare: **Add a Site** → ingresá tu dominio.
2. Cloudflare te da 2 nameservers. En tu registrador, reemplazá los nameservers por esos 2.
3. Esperá la propagación (5 min a 24 h). En Cloudflare, el dominio pasa a "Active".
4. En **DNS → Records**, asegurate de que el registro `A`/`CNAME` del sitio tenga el **proxy naranja (Proxied)** activo. Ese naranja es lo que activa DDoS, WAF y cache de Cloudflare.

Configuración recomendada:
- `A @` → IP de GitHub Pages (o CNAME a `tuusuario.github.io`) con proxy **ON**.
- `CNAME www` → `tuusuario.github.io` con proxy **ON**.
- TTL: **Auto**.

## 2. SSL/TLS (cifrado extremo a extremo)
En Cloudflare → **SSL/TLS**:
- Encryption mode: **Full (strict)**.
- Min. TLS version: **TLS 1.2**.
- TLS 1.3: **On**.
- Automatic HTTPS Rewrites: **On**.
- Always Use HTTPS: **On**.
- HSTS: activar con `max-age=31536000`, includeSubDomains, preload. (Después de probar, enviar a la lista HSTS preload.)

En GitHub Pages: Settings → Pages → **Enforce HTTPS**.

## 3. Velocidad (Speed)
En Cloudflare → **Speed → Optimization**:
- Auto Minify: **JS, CSS, HTML = On**.
- Brotli: **On**.
- HTTP/2: **On** (automático).
- HTTP/3 (QUIC): **On**.
- Early Hints: **On**.
- Rocket Loader: **Off por defecto** (puede romper el JS de la intro). Probalo en staging antes de activarlo.
- Polish (optimización de imágenes): **Lossless** o **Lossy** según gusto. (Plan Pro.)
- Mirage (lazy load de imágenes en móvil): **On** si está disponible.

En el código (ya aplicado en parte):
- Imágenes con `loading="lazy"` y `decoding="async"` (video.html ya lo tiene; logos del nav quedan eager por estar above-the-fold).
- Preload de la fuente crítica (`<link rel="preload" ... as="font" crossorigin>` en index.html).
- SVG de fondo con animaciones CSS internas (sin filtros pesados).

## 4. Cache (Edge + navegador)
En Cloudflare → **Caching → Configuration**:
- Caching Level: **Standard**.
- Browser Cache TTL: **Respect Existing Headers** (el archivo `_headers` del repo lo controla).
- Always Online: **On**.
- Development Mode: **Off** en producción (solo On mientras probás).

**Cache Rules** (Rules → Cache Rules) — crear estas reglas en este orden:

1. **Bypass cache para el formulario (si pasara por tu dominio)**  
   If: `(http.request.uri.path contains "/api")` → Action: **Bypass cache**.  
   (Tu formulario va directo a Google Apps Script, así que normalmente no hace falta, pero sirve si agregás un proxy.)

2. **Cache largo para estáticos**  
   If: `(http.request.uri.path.extension in {"css" "js" "png" "jpg" "jpeg" "svg" "woff2" "webp"})` → Action: **Eligible for cache**, Edge TTL **1 año**, Browser TTL **1 año**.

3. **HTML siempre revalidar**  
   If: `(http.request.uri.path.extension eq "html" or http.request.uri.path eq "/")` → Action: **Eligible for cache**, Edge TTL **4 h**, Browser TTL **0 (respect origin)**.

El archivo `_headers` del repo ya define `Cache-Control` para Cloudflare Pages. Si desplegás en Cloudflare Pages, esas reglas se aplican solas.

Purga de cache en cada deploy:
- Cloudflare → Caching → **Purge Everything** después de cada push importante, o usá la API en el workflow de GitHub Actions.

## 5. WAF (firewall de aplicaciones web)
En Cloudflare → **Security → WAF**:
- **Managed Rules**: activar **Cloudflare Managed Ruleset** y **Cloudflare OWASP Core Ruleset**.
- Sensitivity: **Medium** (subila a High si no rompe nada).
- Action: **Block** para críticos, **Challenge** para el resto.

**Custom Rules** (Rules → Custom Rules) — copiar y pegar:

Regla 1 — Bloquear métodos peligrosos:
```
(http.request.method in {"PUT" "DELETE" "TRACE" "CONNECT" "PATCH"})
```
Action: **Block**.

Regla 2 — Bloquear bots malos por user-agent:
```
(http.user_agent contains "sqlmap") or (http.user_agent contains "nikto") or (http.user_agent contains "masscan") or (http.user_agent contains "nmap") or (http.user_agent contains "gobuster") or (http.user_agent contains "dirbuster")
```
Action: **Block**.

Regla 3 — Rate limit a la página de inscripción (anti-spam):
```
(http.request.uri.path contains "index.html" and http.request.method eq "POST")
```
Action: **Rate limit** — 10 requests por minuto por IP, acción **Block** por 10 minutos.  
(Si el formulario va directo a Google, esto no se dispara; sirve si agregás un proxy.)

Regla 4 — Challenge a países no esperados (opcional):
```
(ip.geoip.country in {"CN" "RU" "KP" "IR"})
```
Action: **Managed Challenge**. (Activar solo si tu audiencia no está ahí.)

## 6. Bots
En Cloudflare → **Security → Bots**:
- Bot Fight Mode: **On** (gratis).
- Super Bot Fight Mode: **On** si tenés plan Pro/Business.
- JavaScript Detections: **On**.

En el código ya existe una trampa para bots (honeypot `insWebsite`). Mantenerla.

Opcional — Cloudflare Turnstile en el formulario:
1. Cloudflare → Turnstile → crear un widget (Managed).
2. Copiar la **Site Key**.
3. En `index.html`, antes del botón de enviar, agregar:
```html
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
<div class="cf-turnstile" data-sitekey="TU_SITE_KEY" data-theme="dark"></div>
```
4. Validar el token en Google Apps Script (verificar con la Secret Key en el servidor). Sin esto, Turnstile solo es decorativo.

## 7. DDoS
- Cloudflare mitiga DDoS L3/L4/L7 automáticamente con el proxy naranja.
- Modo "I'm Under Attack": activarlo manualmente en **Overview** si hay un ataque en curso. Pone un challenge a todos los visitantes.
- Rate limiting (paso 5) cubre abuso L7.

## 8. Encabezados de seguridad (ya en `_headers`)
El archivo `_headers` del repo aplica:
- `Strict-Transport-Security` (HSTS)
- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (desactiva cámara, micro, geo, etc.)
- `Content-Security-Policy` (CSP) adaptada al sitio: permite scripts/estilos propios, imágenes propias, y conexiones a Google Apps Script, Formspree y Discord.

Si algo se rompe (ej. un script externo nuevo), ajustá la CSP en `_headers` y en Cloudflare (Transform Rules → Modify Response Header).

## 9. GitHub (deploy y ramas)
- Usar **GitHub Actions** para desplegar a Cloudflare Pages (o GitHub Pages). Ejemplo mínimo:
```yaml
name: Deploy
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: cloudflare/pages-action@v1
        with:
          apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          projectName: cicatriz-roja
          directory: .
```
- Guardar `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en GitHub → Settings → Secrets.
- Proteger la rama `main`: requerir PR y revisión antes de mergear.
- No subir secretos al repo (`.env`, claves). El `config.js` con `APPS_SCRIPT_URL` es público; eso está bien porque la URL del script ya es pública por diseño.

## 10. Monitoreo
- Cloudflare → Analytics: revisar tráfico, amenazas bloqueadas, cache hit ratio (apuntar a >80%).
- Cloudflare → Security → Events: ver qué se bloqueó.
- GitHub: activar Dependabot (aunque es sitio estático, ayuda con Actions).

## Checklist rápido (copiar y tildar)
- [ ] Dominio en Cloudflare, proxy naranja ON.
- [ ] SSL Full (strict), HSTS, HTTPS forzado.
- [ ] Auto Minify + Brotli + HTTP/2 + HTTP/3 + Early Hints.
- [ ] Cache Rules para estáticos (1 año) y HTML (revalidar).
- [ ] WAF Managed Rules + OWASP activos.
- [ ] Custom Rules: métodos peligrosos, user-agents malos, rate limit.
- [ ] Bot Fight Mode ON.
- [ ] Archivo `_headers` subido al repo.
- [ ] Honeypot en el formulario (ya está).
- [ ] Turnstile agregado (opcional).
- [ ] Deploy automático con GitHub Actions.
- [ ] Rama main protegida.

## Notas finales
- El sitio es estático: no hay servidor propio que atacar. La mayor parte de la protección viene de Cloudflare delante del hosting.
- El envío del formulario va directo a Google Apps Script (URL pública por diseño). La protección real de ese endpoint está en el código de `apps-script/Code.gs` (validación de nick, límites, anti-duplicado por IP). No tocar ese flujo.
- Si agregás Turnstile, validá el token también en `Code.gs` antes de aceptar la inscripción.