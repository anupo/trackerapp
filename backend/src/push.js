// Push sender is injectable so tests can capture notifications without Expo.
let sender = null;

export function setPushSender(fn) {
  sender = fn;
}

async function expoSender(pushToken, message) {
  const { Expo } = await import('expo-server-sdk');
  if (!Expo.isExpoPushToken(pushToken)) return;
  await new Expo().sendPushNotificationsAsync([{ to: pushToken, sound: 'default', channelId: 'packages', ...message }]);
}

export async function sendPush(pushToken, { title, body, data }) {
  if (!pushToken) return;
  try {
    await (sender || expoSender)(pushToken, { title, body, data });
  } catch (err) {
    console.error('push failed', err.message);
  }
}
