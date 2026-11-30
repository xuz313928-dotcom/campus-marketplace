// Endpoint scopes mirror the active Vue administration panels and existing Java permission codes.
export function adminPermission(path,method){
 const read=['GET','HEAD'].includes(method);
 if(path==='/admin/catalog/access')return'*';
 if(/^\/admin\/(?:roles|catalog\/permissions)|^\/admin\/users\/\d+\/roles$/.test(path))return'system:role:assign';
 if(/^\/admin\/users\/(?:ban|\d+\/unban)$/.test(path))return'system:user:ban';
 if(path==='/users')return'system:user:view';
 if(path==='/audit-logs')return'system:audit:view';
 if(/^\/admin\/(?:categories|tags|campuses)(?:\/|$)/.test(path))return'system:'+({categories:'category',tags:'tag',campuses:'campus'}[path.split('/')[2]])+':manage';
 if(/^\/admin\/catalog\/goods/.test(path)||path==='/goods/pending')return read?'system:goods:view':'system:goods:approve';
 if(/^\/goods\/\d+\/approve$/.test(path))return'system:goods:approve';
 if(path==='/posts/manage'||/^\/posts\/\d+\/(?:approve|top)$/.test(path))return'system:post:approve';
 if(/^\/admin\/catalog\/reviews/.test(path))return'system:review:manage';
 if(/^\/admin\/catalog\/reports|^\/reports\/\d+\/handle$/.test(path))return'system:report:handle';
 if(/^\/admin\/catalog\/notifications/.test(path))return'system:broadcast';
 if(/^\/admin\/(?:trades|payments)(?:\/|$)/.test(path))return'system:order:view';
 if(/^\/admin\/refunds(?:\/|$)/.test(path))return read?'system:order:view':'market:order:refund';
 if(/^\/admin\/disputes(?:\/|$)|^\/admin\/meetups\/cases(?:\/|$)|^\/admin\/meetups\/evidence|^\/disputes\/evidence\/.+\/evaluate$/.test(path))return read?'system:dispute:view':'system:dispute:handle';
 if(/^\/admin\/appeals(?:\/|$)/.test(path))return read?'system:appeal:view':'system:appeal:handle';
 if(/^\/admin\/integrations(?:\/|$)/.test(path))return read?'system:config:view':'system:config:update';
 if(/^\/admin\/logistics/.test(path))return['system:logistics:view','system:statistics:view'];
 if(/^\/admin\/statistics/.test(path))return'system:statistics:view';
 if(path==='/admin/maintenance')return'system:task:manage';
 if(path==='/admin/storage')return['system:monitor:view','system:config:view'];
 if(path==='/admin/presentation/upload')return['system:config:update','system:category:manage'];
 if(/^\/admin\/(?:presentation|support|knowledge|algorithms|mail)(?:\/|$)/.test(path))return read?'system:config:view':'system:config:update';
 return null;
}
