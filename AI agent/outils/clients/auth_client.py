import os
import requests

BASE_URL = os.getenv("BACKEND_URL", "http://localhost:3001")


class AuthClient:
    """
    Session HTTP authentifiée contre le backend NestJS.

    Deux modes d'authentification supportés :
    - via token (nouveau, utilisé côté web) : le token JWT vient de la
      session de l'utilisateur connecté sur le frontend React, transmis
      par NestJS. Pas de login() nécessaire, pas de mot de passe.
    - via login() (ancien, utilisé côté terminal/dev) : conservé pour ne
      pas casser le mode CLI existant (main.py en local).
    """

    def __init__(self, token: str | None = None, entreprise_id: int | None = None):
        self.session = requests.Session()
        self.entreprise_id = entreprise_id
        self.user: dict | None = None
        self.base_url = BASE_URL

        if token:
            self.session.headers.update({"Authorization": f"Bearer {token}"})

    def login(self, email: str, password: str) -> dict:
        r = self.session.post(
            f"{BASE_URL}/auth/login",
            json={"email": email, "password": password},
        )
        r.raise_for_status()
        data = r.json()
        self.entreprise_id = data.get("entreprise_id")
        self.user = data.get("user")
        return data

    def choisir_entreprise(self, entreprise_id: int) -> dict:
        r = self.session.post(
            f"{BASE_URL}/auth/choisir-entreprise",
            json={"entreprise_id": entreprise_id},
        )
        r.raise_for_status()
        data = r.json()
        self.entreprise_id = entreprise_id
        return data

    def is_authenticated(self) -> bool:
        return (
            "access_token" in self.session.cookies.get_dict()
            or "Authorization" in self.session.headers
        )


# Conservée pour le mode terminal (main.py, authentifier_backend()) — plus
# utilisée par le mode web, qui crée un AuthClient par session à la place.
auth_client = AuthClient()