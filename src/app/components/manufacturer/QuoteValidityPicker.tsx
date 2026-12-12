import {useState} from 'react';
import {CalendarDays,ChevronDown} from 'lucide-react';
import {Calendar} from '../ui/calendar';
import {Popover,PopoverTrigger,PopoverContent} from '../ui/popover';
import {useCerigaTranslation,activeLocale} from '../../i18n/i18n';
import {quoteValidityDate} from '../../lib/quoteValidity';

export function QuoteValidityPicker({value,today,onChange}:{value:string;today?:string;onChange:(value:string)=>void}){
 const {t}=useCerigaTranslation();const [open,setOpen]=useState(false);
 const selected=value?new Date(value+'T12:00:00'):undefined;
 const minimum=new Date(quoteValidityDate(today,0)+'T00:00:00');
 const choose=(date:Date|undefined)=>{if(!date)return;onChange(`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`);setOpen(false);};
 return <div className="fq-validity"><div className="fq-validity-info"><span id="fq-validity-label">{t('manufacturerQuotes.validUntil')}</span><p>{t('manufacturerQuotes.validityHelp')}</p></div><div className="fq-validity-controls"><Popover open={open} onOpenChange={setOpen}><PopoverTrigger asChild><button type="button" className="fq-validity-trigger" aria-labelledby="fq-validity-label fq-validity-value"><CalendarDays size={16}/><span id="fq-validity-value">{selected&&!Number.isNaN(selected.getTime())?selected.toLocaleDateString(activeLocale(),{day:'numeric',month:'short',year:'numeric'}):t('manufacturerQuotes.validUntil')}</span><ChevronDown size={13} aria-hidden/></button></PopoverTrigger><PopoverContent align="start" className="fq-validity-calendar bg-white text-black p-0 w-auto"><Calendar mode="single" selected={selected} defaultMonth={selected} disabled={{before:minimum}} onSelect={choose} initialFocus/></PopoverContent></Popover><button type="button" className="fq-validity-reset" onClick={()=>onChange(quoteValidityDate(today))}>{t('manufacturerQuotes.validity30')}</button></div></div>;
}
