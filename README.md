# turn-pulse

Mod de Claude Code que dibuja, en una banda justo encima del cuadro del prompt, un panel con el pulso de la sesión:

```
Turno 7        7D ●•••••••••     5H ●●●●●●●●••     CALIENTE 58:17 ✓     ctx 13%
114 tok/s      12% · 22h 35m     77% · 3h 45m      caché 1h             ●•••••••••
```

| Campo | Qué significa |
| --- | --- |
| **Turno N** | Turnos del hilo principal desde que empezó la sesión (o desde el último `/clear`). Los subagentes no cuentan. |
| **tok/s** | Tokens de salida por segundo del turno en curso o del último, medidos desde el primer trozo que llega en streaming hasta el final de cada petición. |
| **7D / 5H** | Uso de los límites semanal y de 5 horas (en suscripción), con el tiempo hasta que se reinician. Verde < 50 %, ámbar < 80 %, rojo a partir de ahí. |
| **Caché** | `CALIENTE mm:ss` mientras la caché del prompt sigue viva, con la cuenta atrás hasta que caduca; `FRÍA` cuando ya caducó (el siguiente mensaje reenviará y reescribirá todo el contexto). `✓` / `✗` indica si la última petición leyó de la caché. El TTL (`5m` o `1h`) se deduce de cómo escribió la última petición en la caché. |
| **ctx %** | Porcentaje de la ventana de contexto que ocupa la última petición; ámbar desde el 65 % y rojo desde el 85 %. |

La cuenta atrás se refresca cada segundo y cada respuesta del modelo reinicia el TTL. En la app de escritorio y en un terminal ancho se dibuja el panel de dos filas; en el móvil o en un terminal estrecho, en una sola línea. Los límites 7D/5H solo aparecen cuando la API los informa (en suscripción), y el panel se aparta mientras una encuesta ocupa la banda.

`/turn-pulse` muestra los mismos datos en texto y qué eventos ha visto el mod, para diagnosticar.

## Instalación

En el prompt de una sesión de Claude Code:

```
/plugin install turn-pulse --marketplace mzabala1/turn-pulse
```

Responde `y` para añadir el marketplace y elige el ámbito de instalación.

Desde una shell:

```
claude plugin marketplace add mzabala1/turn-pulse
claude plugin install turn-pulse@turn-pulse
```

Desde una copia local de esta carpeta:

```
claude plugin marketplace add <ruta-a-esta-carpeta>
claude plugin install turn-pulse@turn-pulse
```

## Desarrollo

```
claude plugin validate .
claude plugin test .
```

Licencia MIT.
