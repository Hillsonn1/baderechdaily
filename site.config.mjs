// Everything you might want to change lives here.
export default {
  name: 'Uvalechtecha Baderech',
  nameHe: 'ובלכתך בדרך',
  taglineHe: 'תלמוד תורה כנגד כולם',
  author: 'Eli Schlesinger',
  // The short description under the headline on the home page.
  // Hebrew words go between {he} and {/he} so they display in the right direction.
  description: 'A short, 3-minute dvar Torah to listen to wherever you are: in the car, waiting on line, at the doctor. You can always be {he}מקיים ובלכתך בדרך{/he}.',
  url: 'https://baderechdaily.com',
  timezone: 'America/New_York',

  // Paste the RSS feed address from Spotify for Creators here
  // (Settings → Availability → RSS Distribution). While it is empty,
  // the site uses data/episodes.json and plays through Spotify's player.
  feedUrl: 'https://anchor.fm/s/11b21cb10/podcast/rss',

  links: {
    spotify: 'https://open.spotify.com/show/5a0mJuq6jc0DuyXh5ZlyTf',
    whatsapp: 'https://chat.whatsapp.com/FvpvNJf0UYr05Ssoai1n6v',   // WhatsApp channel / group invite link
    twentyFourSix: 'https://24six.app/app/podcast/artist/3688', // 24six show link
  },

  // DEDICATIONS
  // For one vort: write the dedication on its own line in the episode description
  // on Spotify, starting with "Dedicated…", "Sponsored…", "L'iluy nishmas…",
  // "לעילוי נשמת…", "לזכות…" or "לרפואת…". The site shows it automatically.
  //
  // For the whole site (say, a sponsor of the week or month), write it here:
  dedication: '',
  // Zelle number shown on the /dedicate page. Leave empty to remove the page.
  zelle: '8452628815',
  // Call-in line (Telnyx number that plays the latest vort). Leave empty to hide.
  phone: '8453768678',
  phoneVanity: '(845) 376-VORT',
  // What the phone line says first. Spelled the way a computer voice should pronounce it.
  phoneGreeting: 'Welcome to Bah-deh-rekh Daily.',
  // Stripe Payment Link (https://buy.stripe.com/...). Leave empty to hide the card option.
  stripe: 'https://buy.stripe.com/bJecN4caj9lTapXbYK8Vi00',

  quote: {
    he: 'אם תעסקו בתורה אז לא תצטרכו לפחד לא מן הלסטים ולא מן הטעות בדרך, כי התורה תנחה אתכם ותציל אתכם מכל פחד וטעות.',
    source: 'כלי יקר',
  },
};
