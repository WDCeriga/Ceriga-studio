import type {ReactNode} from 'react';
export function StudioPageHeading({eyebrow,title,description,className='',children}:{eyebrow:string;title:string;description:string;className?:string;children?:ReactNode}){return <header className={`materials-heading ${className}`}><span className="builder-eyebrow">{eyebrow}</span>{children}<h2>{title}</h2><p>{description}</p></header>}
