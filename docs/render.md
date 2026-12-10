# Deploy LostLink on Render

## 1. Put the source in your GitHub account

Download and unzip the complete source package. Open the inner LostLink folder. It contains render.yaml, Dockerfile, package.json and the src, web and drizzle directories. Create an **empty private** GitHub repository named lostlink. The project website can be public with a private repository.

In Terminal, change into the unzipped LostLink folder, then run the following commands. Replace YOUR-GITHUB-USERNAME with your actual username. Git includes the hidden files needed by the Docker build.

    git init -b main
    git add .
    git commit -m "Prepare LostLink for Render"
    git remote add origin https://github.com/YOUR-GITHUB-USERNAME/lostlink.git
    git push -u origin main

If you prefer GitHub Desktop, create a repository from that same folder, commit the files and choose Publish repository. Check that render.yaml appears at the top level on GitHub.

## 2. Create durable storage on the Turso Free plan

Create a libSQL database named lostlink in Turso Cloud. Copy its database URL and generate a read/write token scoped to this database. With the authenticated Turso CLI, the corresponding commands are:

    turso db create lostlink
    turso db show lostlink --url
    turso db tokens create lostlink

Keep the token in Render’s secret settings. LostLink creates its schema on startup. Accounts, listings, photo bytes, search history and messages all use this database. Render Free can discard local files when it sleeps or restarts, so the production server requires remote database settings. Watch both providers’ free-tier quotas, especially when uploading photos.

## 3. Deploy the free Blueprint

In the Render dashboard choose **New → Blueprint**, connect your GitHub repository and use its root render.yaml. Check that the web service is **Free** with no attached disk. Set TURSO_DATABASE_URL to the database URL and TURSO_AUTH_TOKEN to its token, then deploy. Render supplies the public HTTPS address automatically. For a custom domain, set PUBLIC_ORIGIN to its exact HTTPS origin.

## 4. Verify the live application

Open the service’s onrender.com URL. Create a unique username, register and save the random recovery key in your password manager. Post a listing with a photo. From a second browser profile register another member and message the finder. Redeploy and confirm the accounts, listing, photo and messages persist. To test recovery, sign out, select Forgot password and enter your email, saved key and a new password. Save the replacement key.

A new Turso database starts with the synthetic catalog and no production users. If you have existing live records, back up and migrate them before switching links. The source download excludes personal data and secrets.

References: https://render.com/docs/free · https://turso.tech/pricing · https://docs.turso.tech/cli/db/tokens/create
