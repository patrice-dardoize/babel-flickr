import { fromBase64Url, randomBytes, toBase64Url } from '../core/crypto.js';

export function isWebAuthnSupported() {
  return Boolean(
    window.isSecureContext &&
      navigator.credentials &&
      typeof navigator.credentials.create === 'function' &&
      typeof navigator.credentials.get === 'function' &&
      window.PublicKeyCredential
  );
}

export async function registerBiometric(userLabel = 'babel-flickr-user') {
  if (!isWebAuthnSupported()) {
    throw new Error('WebAuthn unavailable in this context');
  }

  const rpId = window.location.hostname || 'localhost';
  const userId = randomBytes(16);
  const challenge = randomBytes(32);

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'Babel Flickr',
        id: rpId
      },
      user: {
        id: userId,
        name: userLabel,
        displayName: userLabel
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 }
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred'
      },
      timeout: 60000,
      attestation: 'none'
    }
  });

  if (!credential) {
    throw new Error('Credential creation canceled');
  }

  return toBase64Url(credential.rawId);
}

export async function verifyBiometric(storedCredId) {
  if (!isWebAuthnSupported()) {
    throw new Error('WebAuthn unavailable in this context');
  }

  const rpId = window.location.hostname || 'localhost';
  const challenge = randomBytes(32);

  const allowCredentials = storedCredId
    ? [
        {
          type: 'public-key',
          id: fromBase64Url(storedCredId),
          transports: ['internal']
        }
      ]
    : [];

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId,
      allowCredentials,
      userVerification: 'required',
      timeout: 60000
    }
  });

  return Boolean(assertion);
}
