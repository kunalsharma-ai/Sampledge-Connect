import { router } from 'expo-router';
import { useEffect } from 'react';

/**
 * Where social sign-in returns (sampledge://social). The screen that started it reads the result
 * from the browser session; if the system also opens this link, step straight back.
 */
export default function SocialReturn() {
  useEffect(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, []);
  return null;
}
