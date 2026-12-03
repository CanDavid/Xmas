# Poner en marcha Gestiones Xmas

Para activar la aplicación basta con acceso de administración al repositorio GitHub y una cuenta gratuita de Supabase. Los nombres, fotos, correo y contraseña de la familia se introducen únicamente en los paneles privados y en la aplicación.

## 1. Crear el proyecto Supabase

1. Entra en el [panel de Supabase](https://supabase.com/dashboard) y crea un proyecto en el plan **Free**. Elige una de las regiones europeas disponibles.
2. Guarda la contraseña de la base de datos en un gestor de contraseñas. La usan las herramientas de administración, mientras que los teléfonos usan la cuenta familiar de Authentication.
3. En **SQL Editor**, crea una consulta, pega el contenido completo de [202612030001_initial.sql](supabase/migrations/202612030001_initial.sql) y pulsa **Run**.
4. Abre otra consulta, pega [202612030002_gift_photos.sql](supabase/migrations/202612030002_gift_photos.sql) y pulsa **Run**. Ejecuta las migraciones en ese orden una sola vez en el proyecto nuevo.
5. En **Storage**, comprueba que existe el bucket `xmas-photos` con la opción **Public** desactivada. La primera migración crea el bucket y sus reglas de lectura, escritura y borrado. También añade `household_settings` a la publicación de Realtime.

## 2. Crear la cuenta familiar

1. En **Authentication → Sign In / Providers**, mantén activado el proveedor de email y desactiva **Allow new users to sign up** y **Allow anonymous sign-ins**. Consulta la [configuración de Supabase Auth](https://supabase.com/docs/guides/auth/general-configuration).
2. En **Authentication → Users**, elige **Add user → Create user**. Introduce el correo y la contraseña que compartirán los padres y, si el panel lo ofrece, confirma ese correo al crear el usuario. Copia el UUID de la ficha del usuario.
3. Vuelve a **SQL Editor** y ejecuta la siguiente consulta sustituyendo el marcador por el UUID que acabas de copiar. Esta consulta se ejecuta en el panel privado.

   ```sql
   insert into xmas_private.allowed_account (user_id)
   values ('UUID_DE_LA_CUENTA_FAMILIAR'::uuid);
   ```

4. En **Authentication → URL Configuration**, configura **Site URL** y añade a **Redirect URLs** la dirección `https://candavid.github.io/Xmas/`. Para pruebas locales puedes añadir `http://localhost:5173/Xmas/`.
5. En **Connect** o en **Project Settings → API Keys**, copia la **Project URL** y la **Publishable key**. La antigua clave **anon** también sirve. Son los dos valores públicos que utiliza la web.

## 3. Activar GitHub Pages

1. En [CanDavid/Xmas](https://github.com/CanDavid/Xmas), asegúrate de que la implementación esté en `main` y de que el repositorio sea público.
2. Abre **Settings → Secrets and variables → Actions → Variables**. Crea estas dos variables de repositorio con los valores copiados de Supabase.

   | Variable | Valor |
   | --- | --- |
   | `VITE_SUPABASE_URL` | La URL del proyecto Supabase |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | La clave pública publishable o anon |

3. En **Settings → Pages**, selecciona **GitHub Actions** como **Source**. Consulta la [guía de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
4. En **Actions**, abre **Gestiones Xmas**, pulsa **Run workflow** y elige `main`. El flujo ejecuta TypeScript, lint, Vitest, Playwright y la compilación. Publica el artefacto cuando están presentes ambas variables. Las siguientes actualizaciones de `main` ejecutarán el mismo flujo.
5. Cuando la tarea **deploy** termine correctamente, abre [Gestiones Xmas](https://candavid.github.io/Xmas/). Comprueba que se muestra el acceso y que puedes identificarte con el usuario familiar.

## 4. Configurar los móviles

1. En Safari, abre [Gestiones Xmas](https://candavid.github.io/Xmas/), toca **Compartir → Añadir a pantalla de inicio** y abre el icono instalado. En Android, abre el menú del navegador y elige **Instalar aplicación** o **Añadir a pantalla de inicio**.
2. Inicia sesión con la cuenta familiar en cada móvil y guarda el PIN de ese dispositivo. Puedes elegir **Usar 123456** durante el registro del código.
3. En el primer dispositivo, abre el asistente y revisa la campaña Navidad 2026/2027. La configuración propone Caga Tió el 24/12/2026, Papá Noel el 25/12/2026 y Reyes Magos el 06/01/2027. Escribe en privado, uno por línea, los nombres de los destinatarios que quieras incluir.
4. En **Más → Familia**, añade a quienes regalan y a responsables de compra. Cada persona puede desempeñar varias funciones. En el segundo móvil aparecerá la campaña tras desbloquear.

## 5. Comprobar la instalación

| Comprobación | Resultado esperado |
| --- | --- |
| Abrir en una ventana privada sin iniciar sesión | Solo aparece el acceso. Los datos REST y el bucket están protegidos. |
| Entrar con el usuario familiar | Se solicita configurar o introducir el PIN antes de cargar datos. |
| Cambiar de aplicación, ocultar Safari, volver a abrir la PWA o tocar el candado | Se vuelve a pedir el PIN. El selector de iOS puede conservar una vista previa. |
| Crear un regalo de prueba con dos unidades y una foto, y abrir el segundo móvil | Aparece en la campaña correcta. Modificar el mismo registro desde dos fichas abiertas provoca un aviso de conflicto en la ficha antigua. |
| Abrir la URL pública normal del objeto en una ventana privada | La foto no se abre. La aplicación la visualiza mediante un enlace firmado temporal. |
| Probar con otra cuenta, si existe en un proyecto de prueba | La app rechaza la cuenta y sus peticiones no reciben filas familiares. |
| Cambiar un regalo con el segundo móvil desbloqueado | La ficha o la lista se actualiza al recibir Realtime o al volver a consultar. |
| Editar sin red, volver a conectarse y actualizar | Se informa de la falta de conexión y solo se confirma el guardado si Supabase lo acepta. |
| Descargar un ZIP de prueba y restaurarlo | La previsualización coincide con el contenido y se añaden campañas separadas tras confirmar. |

Realiza estas pruebas con registros de ejemplo antes de subir datos familiares. Si los dispositivos pasan meses sin conectarse, abre el panel de Supabase con antelación para reactivar el proyecto si aparece pausado. Mantén el plan Free y usa la copia ZIP desde **Más → Copias de seguridad** al cerrar la campaña.
