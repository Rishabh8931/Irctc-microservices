
import { GoogleOAuthProvider } from '@react-oauth/google';

export default function Providers({
  children,l
}) {
  return (
    <GoogleOAuthProvider
      clientId={process.env.GOOGLE_CLIENT_ID}
    >
      {children}
    </GoogleOAuthProvider>
  );
}
