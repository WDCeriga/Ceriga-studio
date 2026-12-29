/** Plain explanations for the server's AI limits, shown wherever a request is stopped. Unknown messages pass through. */
const LIMIT_EXPLANATIONS:[RegExp,string][]=[
 [/not enough ai credits/i,'You don’t have enough credits for this. Add credits to continue; designing, saving and exporting keep working.'],
 [/daily limit reached for this ai action/i,'You’ve reached today’s limit for this AI action. It resets at midnight UTC; other AI actions still work.'],
 [/your daily ai limit has been reached/i,'You’ve reached the daily AI limit you set. Change it in Credits & usage, or wait until midnight UTC.'],
 [/your monthly credit limit has been reached/i,'You’ve reached the monthly credit limit you set. Change it in Credits & usage, or wait for next month.'],
 [/monthly ai spending ceiling/i,'Ceriga AI has reached its limit for this month, so it’s paused. Nothing is wrong with your work, and nothing was charged.'],
 [/(spending protection paused|cost ceiling is not configured)/i,'AI is paused for a moment to protect against unexpected costs. Nothing was charged. Please try again later.'],
 [/verify your email/i,'Verify your email address to use AI. Check your inbox for the link.'],
 [/too many (open )?price reviews/i,'Too many AI requests are waiting. Finish or close one, then try again.'],
];
export function explainAiLimit(message:string){for(const[pattern,text]of LIMIT_EXPLANATIONS)if(pattern.test(message))return text;return message;}
export function isAiLimitMessage(message:string){return LIMIT_EXPLANATIONS.some(([pattern])=>pattern.test(message));}
