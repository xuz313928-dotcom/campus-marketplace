let entry;
// Carry only the server-loaded conversation header across one immediate navigation.
export function rememberConversationEntry(session,row){
 entry={session,at:Date.now(),row:{conversationId:String(row.conversationId),otherUserId:String(row.otherUserId),otherUsername:row.otherUsername,otherAvatar:row.otherAvatar}};
}
export function takeConversationEntry(session,id,peer){
 const current=entry;entry=undefined;
 if(!current||current.session!==session||Date.now()-current.at>10000||current.row.conversationId!==String(id)||current.row.otherUserId!==String(peer))return null;
 return current.row;
}
