# 分类导航图片

来源：本次通过内置 image_gen 工具（imagegen 技能）生成的通用分类示意图。
仅用于分类导航，不表示商品库存、商品实拍、品牌认证或交易承诺。
实际分类名称、编号、排序、可见状态及自定义图片地址来自后台 API。
后台配置图片优先；缺省或加载失败时使用匹配的示意图。未知分类保留通用入口。
交付为透明 PNG，192×192；原始生成图保留在工具默认产出目录，项目仅打包缩略图。

补充的 office、entertainment、ride、misc 分别为文具笔筒、便携音箱、校园自行车和收纳纸箱。使用同一工具生成并导出透明缩略图。旧站中这四个分类借用的默认路径仅在名称与旧路径都匹配时替换，自定义上传地址优先。

共用生成提示词：
Use case: product-mockup. Asset type: small mobile ecommerce category thumbnail.
Style: premium realistic ecommerce studio product cutout, accurate materials,
elegant bright neutral lighting, quiet soft contact shadow. One cohesive grouped
still-life centered in a square canvas; products fill 82 percent of canvas;
full silhouettes intact. Truly transparent background. No text, no letters,
no logo, no brand, no watermark, no icon circle, no colored tile, no UI.
This is a generic category illustration, not an item for sale.

每图主体提示：
- digital.png: matte charcoal wireless over-ear headphones and a small silver tablet behind them.
- books.png: three slim cream, pale mint and sand textbooks, with an open notebook in front.
- sports.png: a white athletic sneaker with an orange basketball behind it.
- fashion.png: a sand casual jacket with a small cream canvas tote.
- beauty.png: a frosted green pump bottle, ivory cream jar and blush pink tube.
- living.png: a cream electric kettle with sage handle and an ivory ceramic mug.

页面参照：用户提供的得物购物页截图，采用白底实物入口与下置文字的布局。
