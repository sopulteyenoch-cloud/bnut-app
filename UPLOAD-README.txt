BNUT upload package (InfinityFree subfolder install)

1. In InfinityFree, open the MySQL database page and note the exact MySQL hostname, database name, username, and password.
2. Edit db.php in this folder and replace the four YOUR_... values with those database details. Do not share db.php publicly with anyone.
3. In phpMyAdmin, select that database and import schema.sql.
4. In the website File Manager, open htdocs/bnut-api. Upload the CONTENTS of this folder there so index.html, app.js, db.php, and the PHP endpoints are directly inside htdocs/bnut-api. Keep uploads/ and its files inside that folder.
5. Open https://enochdigitalsolutions.infinityfree.com/bnut-api/ . Keep using the .com host shown in your browser if that is the active account address; API calls automatically use the same host and folder as the page.

The home feed and reels use posts.php/reels.php. The two archived media files are included and are shown in Reels even if the database contains no reel rows yet. Posting text and uploading new reels require a working PHP/MySQL setup. Live camera preview only appears on the device opening the page; this package does not provide internet-wide live broadcasting. Marketplace and Jobs forms are not included in the source archive, so their buttons explain the missing setup rather than saving incomplete entries.

Keep the site folder public in htdocs to make it accessible to visitors anywhere. Uploading this folder does not change the parent website at the domain root.

Security: the source ZIP included a database password. This package omits it. Change that MySQL password in the hosting panel and update db.php before publishing, because the old password was present in a shared archive.
