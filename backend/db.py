import os
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parent

# Read backend/.env
load_dotenv(BACKEND_DIR / ".env")


def get_db_connection():
    """Create a secure connection to the Aiven MySQL database."""

    required_variables = (
        "DB_HOST",
        "DB_PORT",
        "DB_USER",
        "DB_PASSWORD",
        "DB_NAME",
    )

    missing_variables = [
        variable
        for variable in required_variables
        if not os.getenv(variable)
    ]

    if missing_variables:
        raise RuntimeError(
            "Missing database environment variables: "
            + ", ".join(missing_variables)
        )

    ca_value = os.getenv("DB_SSL_CA", "ca.pem")
    ca_path = Path(ca_value)

    if not ca_path.is_absolute():
        ca_path = BACKEND_DIR / ca_path

    if not ca_path.exists():
        raise RuntimeError(
            f"Aiven SSL certificate was not found: {ca_path}"
        )

    return mysql.connector.connect(
        host=os.environ["DB_HOST"],
        port=int(os.environ["DB_PORT"]),
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        database=os.environ["DB_NAME"],
        ssl_ca=str(ca_path),
        ssl_verify_cert=True,
        ssl_verify_identity=True,
        connection_timeout=10,
    )