import test from 'node:test';
import assert from 'node:assert/strict';
import {accountCallback,accountLanding,sessionStatus,authErrorMessage} from '../dist/auth-flow.js';

test('email links target the configured stable account origin, never a retired deployment',()=>{
 assert.equal(accountCallback('https://deployment--example.amplify.app/#account','verification','https://preview-example--example.amplify.app'),'https://preview-example--example.amplify.app/?auth=verification#account');
 assert.equal(accountCallback('https://deployment--example.amplify.app/?amplifygen3_code=secret#account','reset','https://preview-example--example.amplify.app'),'https://preview-example--example.amplify.app/?auth=reset#account');
 assert.equal(accountCallback('https://deployment--example.amplify.app/#account','verification','https://app-example.amplify.app'),'https://app-example.amplify.app/?auth=verification#account');
 assert.equal(accountCallback('https://app-example.amplify.app/#account','reset','https://app-example.amplify.app'),'https://app-example.amplify.app/?auth=reset#account');
 assert.equal(accountCallback('http://localhost:8000/','verification'),'http://localhost:8000/?auth=verification#account');
});
test('recognizes comeback, old SDK landing and password reset without accepting a URL as verified',()=>{
 const root='https://preview-example--example.amplify.app/';
 assert.equal(accountLanding(root+'?auth=verification#account').kind,'verification');
 assert.equal(accountLanding(root+'?amplifygen3_mode=token').kind,'verification');
 assert.equal(accountLanding(root+'?amplifygen3_code=one-use').kind,'verification');
 assert.deepEqual(accountLanding(root+'?auth=reset&token=abc#account'),{kind:'reset',token:'abc'});
 assert.equal(accountLanding(root+'?auth=reset#account').kind,'reset-expired');
 assert.equal(accountLanding(root+'?error=TOKEN_EXPIRED').kind,'error');
 assert.equal(accountLanding(root).kind,'normal');
 assert.equal(sessionStatus(null),'missing');
 assert.equal(sessionStatus({user:{emailVerified:false}}),'unverified');
 assert.equal(sessionStatus({user:{emailVerified:true}}),'verified');
 assert.equal(sessionStatus({user:{}}),'unknown');
});
test('distinguishes rejected passwords, expired links, origin failures and rate limits',()=>{
 assert.match(authErrorMessage({code:'EMAIL_NOT_VERIFIED'}),/60 seconds/);
 assert.match(authErrorMessage({code:'INVALID_EMAIL_OR_PASSWORD'}),/Forgot password/);
 assert.match(authErrorMessage({code:'TOKEN_EXPIRED'}),/invalid or expired/);
 assert.match(authErrorMessage({code:'INVALID_CALLBACK_URL'}),/not accepted/);
 assert.match(authErrorMessage({code:'over_request_rate_limit',retryAfter:25}),/25 seconds/);
});
