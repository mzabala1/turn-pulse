# turn-pulse

Mod de Claude Code que fija una línea de estado bajo el prompt con cuatro datos de la sesión:

```
Turno 7  ·  114 tok/s  ·  ● CALIENTE 58:17 ✓ (TTL 1h)  ·  ctx 13%
```

| Campo | Qué significa |
| --- | --- |
| **Turno N** | Turnos del hilo principal desde que empezó la sesión (o desde el último `/clear`). Los subagentes no cuentan. |
| **tok/s** | Tokens de salida por segundo del turno en curso o del último, medidos desde el primer trozo que llega en streaming hasta el final de cada petición. |
| **Caché** | `● CALIENTE mm:ss` mientras la caché del prompt sigue viva, con la cuenta atrás hasta que caduca; `○ FRÍA` cuando ya caducó (el siguiente mensaje reenviará y reescribirá todo el contexto). `✓` / `✗` indica si la última petición leyó de la caché. El TTL (`5m` o `1h`) se deduce de cómo escribió la última petición en la caché. |
| **ctx %** | Porcentaje de la ventana de contexto que ocupa la última petición. |

La cuenta atrás se refresca cada segundo. Cada respuesta del modelo reinicia el TTL.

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
