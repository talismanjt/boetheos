# Install Boetho

Choose the installer for your machine. Both desktop builds connect to a Laravel API and PostgreSQL database running on the same machine.

| Platform | Download | Install |
| --- | --- | --- |
| Windows x64 | [Boetho Setup (.exe)](../boetho-frontend/release/0.2.1/Boetho-Setup-0.2.1-x64.exe) | Run Setup and open **Boetho** from Start. The installer is unsigned and Windows may display a publisher warning. |
| macOS Apple Silicon | [Boetho disk image (.dmg)](../boetho-frontend/release/0.2.1/Boetho-0.2.1-arm64.dmg) | Open the disk image, drag Boetho into Applications, and eject the image. The app uses an ad-hoc signature. |

## Update an existing install

Close Boetho and install the current desktop build over your previous copy. Reopen it and check the version next to the wordmark. The current label reads **Beta · v0.2.1** on the sign-in screen and dashboard. This desktop update uses the same Laravel API, PostgreSQL database, and saved workspaces as v0.2.0.

**Check updates** in a workspace checks that project’s Git repository. For Boetho desktop releases, use the downloads on this page.

## Before your first sign-in

Prepare the API and database using the steps below. If you only have a desktop installer, download the backend source ZIP as well. For projects you launch through Boetho, install their own dependencies and any required tools such as Node.js and Git.

On Windows, Boetho runs startup commands through Command Prompt. Use Windows paths and commands such as `npm run dev`. For an executable in a path with spaces, quote the path. For a PowerShell script, call PowerShell explicitly from the startup command.

## Set up the local API

You need [PHP 8.3 or newer with `pdo_pgsql`](https://laravel.com/docs/13.x/deployment#server-requirements), [Composer](https://getcomposer.org/download/), and a local [PostgreSQL](https://www.postgresql.org/download/) server. Use the backend source folder from your Boetho checkout, or extract the [backend source ZIP](../boetho-frontend/release/0.2.0/Boetho-Backend-0.2.0.zip). Run the following commands from that folder.

1. Start PostgreSQL and create a database named `boetho`. If your default PostgreSQL role can create a database on the local server, run:

   ```bash
   createdb -h 127.0.0.1 -p 5432 boetho
   ```

   If PostgreSQL uses a different account, pass `-U` followed by that role. Use the same role in `.env`. If `createdb` is unavailable in PowerShell, create the database in pgAdmin or run `createdb.exe` from the PostgreSQL installation’s `bin` directory.

2. Install the PHP dependencies and initialize the environment. Keep any existing `.env` when updating an install. If Composer already created `.env` but `APP_KEY` is empty, run `php artisan key:generate`.

   ```bash
   composer install
   if [ ! -f .env ]; then
     cp .env.example .env && php artisan key:generate
   fi
   ```

   On Windows, use PowerShell:

   ```powershell
   composer install
   if (-not (Test-Path .env)) {
     Copy-Item .env.example .env
     php artisan key:generate
   }
   ```

3. Set the following database variables in `boetho-backend/.env`. Replace `YOUR_POSTGRES_ROLE` and enter a password if your local server requires one.

   ```dotenv
   DB_CONNECTION=pgsql
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_DATABASE=boetho
   DB_USERNAME=YOUR_POSTGRES_ROLE
   DB_PASSWORD=
   ```

4. Apply the database migrations.

   ```sh
   php artisan migrate
   ```

5. Open Boetho and choose **Manage Boetho backend** on the sign-in screen. Select the `boetho-backend` folder and choose **Start backend**. Watch the logs until the API shows as running, then close the panel and sign in or create an account.

   To run the API in a terminal, use the command below. The desktop panel shows an already-running API as external. The terminal that started it keeps its logs.

   ```sh
   php artisan serve --host=127.0.0.1 --port=8090
   ```

   Open `http://127.0.0.1:8090/up` to check health. Run `php artisan migrate:status` in the backend folder to check the database.

## Configure project environments

Open **Edit environment** on a saved app row to see the project’s `.env` and read-only `.env.example`. If `.env` is missing, you can use the example as a starting draft. Explicitly save to write it to disk. If another program changed the file while the editor was open, reload before applying your edits.

Use **Manage Boetho backend** to edit the API’s own environment after you’ve selected its folder. Keep database credentials and application keys local. For apps that load variables at startup, stop and start the app after saving.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The sign-in screen reports that the API is unreachable | Check that `http://127.0.0.1:8090/up` responds. Keep Laravel running on port `8090` while you use Boetho. |
| Laravel reports a PostgreSQL connection error | Check the server is running, the database exists, and the role and password in `.env` match your local PostgreSQL setup. Check `php -m` for `pdo_pgsql`. |
| Discovery returns zero apps | Check that the selected folder contains either a Node project with a `dev` or `start` script or a Laravel project with `artisan` and `composer.json`. You can also configure an app manually. |
| A saved app fails to start | Inspect its logs. Confirm the command works in its working directory from Terminal, its dependencies are installed, and its required environment variables are available. |
| A launch command can’t find Node.js or another executable | On Windows, check your user PATH and reopen Boetho after updating it. On macOS, check that your interactive login shell loads the version manager. You can also use the executable’s absolute path. |
| Boetho reports that a port is in use | Check for another process using the port. To change your app’s port, update both the startup command or app config and the expected port in Boetho. |
| A Git check cannot find an upstream | From the folder you checked, use `git branch -vv` to see whether the current branch tracks a remote branch. |

