from fastapi.testclient import TestClient
from app.main import app


def test_local_cors_preflight_accepts_authorization_and_content_type():
    with TestClient(app) as client:
        response = client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "authorization" in response.headers.get("access-control-allow-headers", "").lower() or response.headers.get("access-control-allow-headers") == "*"
    assert response.headers.get("access-control-allow-credentials") in (None, "false")


def test_worker_cannot_close_referral_without_verified_outcome():
    with TestClient(app) as client:
        login = client.post("/api/v1/auth/login", json={
            "email": "worker@poshansetu.demo",
            "password": "ChangeMeWorker2026!",
        })
        assert login.status_code == 200
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        overview = client.get("/api/v1/worker/overview", headers=headers)
        assert overview.status_code == 200
        referrals = overview.json()["referrals"]
        assert referrals, "The synthetic demo centre should include at least one open referral."
        referral_id = referrals[0]["id"]
        response = client.patch(
            f"/api/v1/worker/referrals/{referral_id}",
            headers=headers,
            json={"status": "closed", "outcome_note": ""},
        )
    assert response.status_code == 422


def test_cdpo_account_is_limited_to_assigned_block():
    with TestClient(app) as client:
        admin_login = client.post("/api/v1/auth/login", json={
            "email": "admin@poshansetu.demo",
            "password": "ChangeMeAdmin2026!",
        })
        assert admin_login.status_code == 200
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
        create = client.post("/api/v1/admin/users", headers=admin_headers, json={
            "email": "cdpo-akrani@poshansetu.demo",
            "password": "A-Strong-Temporary-Password-26!",
            "full_name": "CDPO Akrani",
            "role": "cdpo",
            "scope_district": "Nandurbar (demonstration)",
            "scope_block": "Akrani",
        })
        assert create.status_code == 200, create.text
        login = client.post("/api/v1/auth/login", json={
            "email": "cdpo-akrani@poshansetu.demo",
            "password": "A-Strong-Temporary-Password-26!",
        })
        assert login.status_code == 200
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        centres = client.get("/api/v1/admin/centres", headers=headers)
        assert centres.status_code == 200
        assert centres.json()
        assert all(item["block"] == "Akrani" for item in centres.json())
        overview = client.get("/api/v1/admin/overview", headers=headers)
        assert overview.status_code == 200
        assert overview.json()["centre_count"] == len(centres.json())


def test_guest_cannot_read_or_change_protected_records():
    with TestClient(app) as client:
        assert client.get('/api/v1/admin/children').status_code == 401
        assert client.get('/api/v1/worker/overview').status_code == 401
        assert client.patch('/api/v1/admin/actions/1', json={'status':'completed'}).status_code == 401
        assert client.post('/api/v1/public/simulation/run', json={'alerts_per_day':41}).status_code == 422
