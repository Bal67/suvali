// A callback is navigation, not proof of identity. Only a verified AWS session authorizes profiles.
import {cloudConfig} from './cloud-config.js';
export function accountCallback(href, kind, authOrigin=cloudConfig.authOrigin){
 const current=new URL(href);
 const target=new URL('/',authOrigin||current.origin);
 target.searchParams.set('auth',kind==='reset'?'reset':'verification');
 target.hash='account';
 return target.href;
}
export function accountLanding(href){
 const u=new URL(href),p=u.searchParams;
 const token=p.get('token');
 if(token)return {kind:'reset',token};
 const err=p.get('error');
 if(err&&['INVALID_TOKEN','TOKEN_EXPIRED','INVALID_CALLBACK_URL','TWO_FACTOR_REQUIRED','INVALID_ORIGIN'].includes(err))return {kind:'error',error:err};
 // Includes legacy SDK-generated redirects; let the SDK redeem and strip its own codes.
 if(p.get('auth')==='verification'||p.has('amplifygen3_code')||p.has('amplifygen3_resume')||p.get('amplifygen3_mode')==='token')return {kind:'verification'};
 if(p.get('auth')==='reset')return {kind:'reset-expired'};
 return {kind:'normal'};
}
export function sessionStatus(session){
 if(!session?.user)return 'missing';
 if(session.user.emailVerified===true)return 'verified';
 if(session.user.emailVerified===false)return 'unverified';
 return 'unknown';
}
export const verificationReturnMessage="You’re back from an email link. Sign in using the email and password you registered with. If AWS says your address is not verified, request a fresh verification email.";
export function authErrorMessage(e){
 switch(e?.code){
 case 'EMAIL_NOT_VERIFIED':return 'Your email is not verified yet. Open the newest verification email, then sign in here. Wait at least 60 seconds before resending.';
 case 'INVALID_EMAIL_OR_PASSWORD':return 'Email or password is incorrect. If you have verified your email, use Forgot password to reset it.';
 case 'INVALID_CALLBACK_URL':case 'INVALID_ORIGIN':return 'This app address was not accepted by AWS. Open Suvali’s current preview address and try again.';
 case 'INVALID_TOKEN':case 'TOKEN_EXPIRED':return 'This email link is invalid or expired. Request a fresh verification or password-reset email.';
 case 'SESSION_NOT_FOUND':return 'Your session could not be established. Sign in again using the email you verified.';
 case 'over_request_rate_limit':return 'Too many requests. Please wait '+(Number.isFinite(e.retryAfter)&&e.retryAfter>0?Math.ceil(e.retryAfter)+' seconds':'at least a minute')+' before trying again.';
 default:if(e?.status===0)return 'Could not reach AWS. Check your connection and try again.';return 'The account request could not be completed. Please try again.';
 }
}
