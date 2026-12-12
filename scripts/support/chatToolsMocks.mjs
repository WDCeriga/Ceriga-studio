import * as React from 'react';
export const chatToolsMocks={
 ChatAddMenu:({disabled})=>React.createElement('button',{type:'button',disabled,'aria-label':'Add to message'},'+'),
 ChatMessageActions:()=>React.createElement('button',{type:'button','aria-label':'Message actions'},'…'),
 ChatOrderReference:({id})=>React.createElement('span',null,'ORD-'+id.slice(0,8)),
 ChatDay:({date})=>React.createElement('time',null,new Date(date).toLocaleDateString('en-GB')),
 chatDayKey:value=>new Date(value).toLocaleDateString('en-GB'),
 chatDate:value=>new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}),
 chatTimestamp:value=>new Date(value).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),
};
