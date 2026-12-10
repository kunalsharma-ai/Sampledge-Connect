/** This device's language choice (null: follow the browser). The account copy syncs on top. */
export const LANGUAGE_KEY = 'sampconnect.language';

/**
 * Runs before the page paints: sets <html lang dir> from the saved choice (or the browser's
 * language), so right-to-left languages don't flash left-to-right.
 */
export const languageInitScript = `(function(){try{var R=['ar','he','fa','ur'];var c=localStorage.getItem('${LANGUAGE_KEY}');var l=c||(navigator.language||'en');var b=l.split('-')[0].toLowerCase();document.documentElement.lang=l;document.documentElement.dir=R.indexOf(b)>=0?'rtl':'ltr';}catch(e){}})();`;
