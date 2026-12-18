import { SignJWT } from 'jose';

export async function signLocalJwt(config, user) {
  const secret = new TextEncoder().encode(config.jwtSecret);
  return new SignJWT({
    email: user.email || '',
    role: user.role || 'CITIZEN',
    ngoIds: user.ngoIds || [],
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(config.jwtExpiresIn)
    .sign(secret);
}
