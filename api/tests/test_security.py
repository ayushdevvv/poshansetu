from app.security import hash_password,verify_password

def test_password_hash_round_trip():
    hashed=hash_password("A-long-demo-password-2026!")
    assert verify_password("A-long-demo-password-2026!",hashed)
    assert not verify_password("wrong-password",hashed)
