import { Amplify } from 'aws-amplify';

export const AUTH_MODE = (import.meta.env.VITE_AUTH_MODE || 'local').toLowerCase();
export const isCognitoMode = AUTH_MODE === 'aws' || AUTH_MODE === 'cognito';

export function configureAmplify() {
  if (!isCognitoMode) return false;

  Amplify.configure({
    Auth: {
      Cognito: {
        region: import.meta.env.VITE_AWS_REGION || 'us-east-1',
        userPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID || '',
        userPoolClientId: import.meta.env.VITE_COGNITO_CLIENT_ID || '',
        loginWith: { email: true },
      },
    },
  });
  return true;
}

configureAmplify();
