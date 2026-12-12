import {getSupabase} from './supabaseClient';
export const notificationCategories=['orders','production','shipping','payments','messages','tasks'] as const;
export type NotificationCategory=typeof notificationCategories[number];
export type NotificationPreferences=Record<NotificationCategory,{inApp:boolean;email:boolean}>;
export type AdminNotification={id:string;title:string;body:string;at:string;read:boolean;category:NotificationCategory;action:string|null;href:string|null;orderId:string|null;orderName:string|null;orderStatus:string|null};
export type NotificationWorkspace={items:AdminNotification[];preferences:NotificationPreferences;emailAvailable:boolean;unread:number;actionCount:number;total:number};
export async function loadAdminNotifications(limit:number,sort:string,view='all',category='all',search=''):Promise<NotificationWorkspace>{
 const {data,error}=await getSupabase().rpc('admin_notification_workspace_filtered',{p_limit:limit,p_sort:sort,p_view:view,p_category:category,p_search:search});
 if(error)throw new Error(error.message);
 if(!data||!Array.isArray(data.items)||!Number.isSafeInteger(data.total)||!Number.isSafeInteger(data.unread)||!Number.isSafeInteger(data.actionCount)||!data.preferences||notificationCategories.some(k=>typeof data.preferences[k]?.inApp!=='boolean'||typeof data.preferences[k]?.email!=='boolean'))throw new Error('Invalid notification response');
 return data;
}
export async function saveAdminNotificationPreferences(channels:NotificationPreferences){
 const {data,error}=await getSupabase().rpc('admin_notification_preferences_save',{p_channels:channels});
 if(error)throw new Error(error.message);
 if(!data||notificationCategories.some(k=>typeof data[k]?.inApp!=='boolean'||typeof data[k]?.email!=='boolean'))throw new Error('Notification preferences were not saved');
 return data as NotificationPreferences;
}
