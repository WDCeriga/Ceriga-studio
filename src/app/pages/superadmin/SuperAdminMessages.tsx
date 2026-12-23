import { MessagesHub } from '../../components/messages/MessagesHub';
/** Superadmin Messages (Figma "redesigned pages" → Messages · SA 01–05). The factory inbox tools (account manager,
 *  subject, linked order via admin_chat_inbox_details / admin_chat_assignees / admin_chat_update_thread) sit in the chat's side panel. */
export function SuperAdminMessages() { return <MessagesHub role="superadmin" />; }
