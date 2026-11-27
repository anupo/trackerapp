import React, { useEffect } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';
import Constants from 'expo-constants';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { Provider } from './api';
import { completeSignIn } from './auth';
import { colors } from './theme';

WebBrowser.maybeCompleteAuthSession();

/** "Sign in with Apple" (iOS) and "Continue with Google" buttons. Calls onDone after a successful sign-in. */
export function SignInButtons({ onDone }: { onDone: () => void }) {
  const extra = Constants.expoConfig?.extra ?? {};
  const [, response, promptGoogle] = Google.useIdTokenAuthRequest({
    iosClientId: extra.googleIosClientId,
    androidClientId: extra.googleAndroidClientId
  });

  const finish = async (provider: Provider, idToken: string | null | undefined) => {
    if (!idToken) return Alert.alert('Sign-in failed', 'No token was returned.');
    try {
      const r = await completeSignIn(provider, idToken);
      if (r === 'cancelled') return;
      Alert.alert(r === 'restored' ? 'Account restored' : 'Account backed up',
        r === 'restored' ? 'Your packages and subscription are back.' : 'You can now restore this account on any device.');
      onDone();
    } catch (e) {
      Alert.alert('Sign-in failed', (e as Error).message);
    }
  };

  useEffect(() => {
    if (response?.type === 'success') finish('google', response.params?.id_token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response]);

  const apple = async () => {
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL]
      });
      await finish('apple', cred.identityToken);
    } catch (e: any) {
      if (e?.code !== 'ERR_REQUEST_CANCELED') Alert.alert('Sign-in failed', e?.message ?? '');
    }
  };

  return (
    <View style={{ gap: 10 }}>
      {Platform.OS === 'ios' && (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={10}
          style={{ height: 44 }}
          onPress={apple}
        />
      )}
      <Pressable onPress={() => promptGoogle()}
        style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontWeight: '600', color: colors.text }}>Continue with Google</Text>
      </Pressable>
    </View>
  );
}
