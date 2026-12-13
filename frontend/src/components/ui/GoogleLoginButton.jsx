

import { GoogleLogin } from '@react-oauth/google';
import { authApi } from '../../api/auth.api';

export function GoogleSignIn() {
  const handleSuccess = async (credentialResponse) => {
    const idToken = credentialResponse.credential;

    if (!idToken) return;

    const data = await authApi.googleAuth(idToken);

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
