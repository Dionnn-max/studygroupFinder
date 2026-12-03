# Database Persistence Update

This version connects the remaining main pages and actions to Flask and MySQL.

## Important first step for the existing database

Run this once from the project folder before starting Flask:

```bash
/usr/local/mysql/bin/mysql -h 127.0.0.1 -P 3306 -u root -p study_group_finder < database/upgrade_existing_database.sql
```

Enter your MySQL password when prompted. The upgrade keeps all existing accounts and data.

## Start the website

```bash
python3 -m pip install -r backend/requirements.txt
python3 backend/app.py
```

Then open:

```text
http://127.0.0.1:5000/login.html
```

## Actions now stored in MySQL

- Registration, login, and profile changes
- Add or remove courses
- Create and edit study groups
- Open, approval-required, and invite-only access settings
- Meeting time, location, capacity, and preferences
- Join and leave open groups
- Send, approve, and reject join requests
- Remove a group member
- Close a group
- Dashboard, member count, available spaces, and group lists

Refreshing the browser reloads these values from MySQL instead of restoring the old sample values.
