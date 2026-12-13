

import { GoogleLogin } from '@react-oauth/google';

export function GoogleSignIn() {

  const handleSuccess = async (credentialResponse) => {

    const idToken = credentialResponse.credential;

    if (!idToken) return;

    const response = await fetch(
      'http://localhost:4001/api/v1/auth/google',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ idToken }),
      }
    );

    const data = await response.json();

    console.log(data);
  };

  return (
    <div className="google-login">
  <GoogleLogin
    onSuccess={handleSuccess}
    onError={() => console.log("Google Login Failed")}
    ux_mode="popup"
    use_fedcm_for_button={false}
  />
</div>
  );
}
