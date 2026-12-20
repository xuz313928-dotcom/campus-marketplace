// Keep only what was visible on the card. Prices, ownership and actions
// always come from the current detail request.
let preview
export function rememberProduct(id,title,cover,now=Date.now()){
  preview={id:String(id),title,cover,expires:now+5000}
}
export function takeProduct(id,now=Date.now()){
  const item=preview
  preview=null
  return item?.id===String(id)&&item.expires>now?{title:item.title,cover:item.cover}:null
}
