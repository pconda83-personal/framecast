// page/needs.js: what a page needs from you that only your own Chrome can do, where you're signed in.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// Words on a page that needs your own Chrome (lower case), in English, Spanish, French, German,
// Portuguese, Italian, Japanese, Chinese and Russian. Only phrases that ask you to do something, so
// an ordinary page that mentions "sign in" in its menu isn't caught.
const NEEDS_WORDS = {
  robot: new RegExp(
    [
      'just a moment',
      'security verification',
      'verify you are human',
      'verifying you are human',
      'checking your browser',
      'checking if the site connection is secure',
      'are you a robot',
      'not a robot',
      'human verification',
      'unusual traffic',
      'attention required',
      'captcha',
      'press (and|&) hold',
      'no soy un robot',
      'eres humano',
      'je ne suis pas un robot',
      'êtes humain',
      'ich bin kein roboter',
      'ein mensch sind',
      'não sou um robô',
      'você é humano',
      'non sono un robot',
      'ロボットではありません',
      '人間であることを確認',
      '人机验证',
      '我不是机器人',
      'я не робот',
      'что вы человек',
    ].join('|'),
  ),
  signin: new RegExp(
    [
      'sign in to (confirm|watch|continue|view)',
      'log ?in to (watch|continue|view)',
      'you must (be )?(signed|logged) in',
      'members only',
      'inicia sesión para',
      'connectez-vous pour',
      'melde dich an, um',
      'faça login para',
      'accedi per',
      'ログインして',
      '登录后',
      'войдите, чтобы',
    ].join('|'),
  ),
  age: new RegExp(
    [
      'confirm your age',
      'age.?restricted',
      'are you (over )?18',
      'age verification',
      'verify your age',
      'mayor de 18',
      'mayor de edad',
      'avez-vous 18 ans',
      'plus de 18 ans',
      'über 18',
      'maior de 18',
      'maggiorenne',
      '18歳以上',
      '已满18',
      'старше 18',
    ].join('|'),
  ),
};

// The frames and boxes of the usual "checking you're human" services.
const ROBOT_CHECKS =
  'iframe[src*="challenges.cloudflare.com"], iframe[src*="/recaptcha/"], iframe[src*="hcaptcha.com"], iframe[src*="captcha-delivery.com"], iframe[src*="arkoselabs.com"], #challenge-form, .cf-turnstile, .g-recaptcha, .h-captcha, #px-captcha';

// Only a check you can see on the first screen counts: many ordinary pages load Google's invisible
// reCAPTCHA (a hidden frame) or have one in a comment form further down (DeoVR, AirPano: 2026-12-05).
function onFirstScreen(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 60 || r.height < 40 || r.top >= innerHeight || r.bottom <= 0) return false;
  return getComputedStyle(el).visibility !== 'hidden';
}

// v: the video found on the page, if any. Answers null, or:
//   robot   a "checking you're human" page or check box     signin  the site wants you signed in
//   age     it wants to confirm your age                    drm     the video is protected, so VR can't show its picture
// Spotted first by things that look the same in every language (the check box's frame, a password
// box), then by the page's words (English, plus the most common other languages: NEEDS_WORDS).
function pageNeeds(v) {
  const words = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 1500) : '')).toLowerCase();
  if ([...document.querySelectorAll(ROBOT_CHECKS)].some(onFirstScreen) || NEEDS_WORDS.robot.test(words)) return 'robot';
  if (v) return v.mediaKeys ? 'drm' : null;
  const passwordBox = [...document.querySelectorAll('input[type=password]')].some(i => i.offsetWidth > 0);
  if (passwordBox || NEEDS_WORDS.signin.test(words)) return 'signin';
  return NEEDS_WORDS.age.test(words) ? 'age' : null;
}
