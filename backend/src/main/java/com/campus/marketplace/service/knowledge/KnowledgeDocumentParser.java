package com.campus.marketplace.service.knowledge;

import com.campus.marketplace.common.exception.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.usermodel.*;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.security.MessageDigest;
import java.util.*;

/** 只提取上传文档文本，不保留公开原件，不访问链接或执行文档内嵌内容。 */
@Component
public class KnowledgeDocumentParser {
    public static final long MAX_UPLOAD_BYTES=10L*1024*1024;
    public static final int MAX_TEXT=1_000_000,MAX_CHUNKS=2000,CHUNK_SIZE=360;
    public static final List<String> TYPES=List.of("txt","md","pdf","docx");
    public record Parsed(String filename,String sha256,List<KnowledgeDtos.Chunk> chunks) {
        @Override public String toString(){return "ParsedKnowledge[chunks="+chunks.size()+"]";}
    }
    private record Section(String text,Integer page){}
    public Parsed parse(MultipartFile file){
        if(file==null||file.isEmpty()||file.getSize()>MAX_UPLOAD_BYTES)throw invalid("请选择非空且不超过10MiB的文档");
        String filename=Objects.toString(file.getOriginalFilename(),"").replace('\\','/');filename=filename.substring(filename.lastIndexOf('/')+1).trim();
        if(filename.isBlank()||filename.length()>255||filename.chars().anyMatch(Character::isISOControl))throw invalid("文档文件名无效");
        String type=filename.substring(filename.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
        if(!TYPES.contains(type))throw invalid("仅支持txt、md、pdf和docx文档");
        boolean preserveParagraphs=type.equals("txt")||type.equals("md");
        try{
            byte[] bytes;try(InputStream in=file.getInputStream()){bytes=in.readNBytes((int)MAX_UPLOAD_BYTES+1);}
            if(bytes.length==0||bytes.length>MAX_UPLOAD_BYTES)throw invalid("文档大小超过限制");
            List<Section> sections=new ArrayList<>();int total=0;
            if(type.equals("pdf")){
                if(bytes.length<5||!new String(bytes,0,5,StandardCharsets.US_ASCII).equals("%PDF-"))throw invalid("PDF文件内容与扩展名不符");
                try(var document=Loader.loadPDF(bytes)){
                    if(document.isEncrypted())throw invalid("暂不支持加密PDF，请上传可直接阅读的文档");
                    if(document.getNumberOfPages()>500)throw invalid("PDF页数不能超过500页");
                    PDFTextStripper stripper=new PDFTextStripper();
                    for(int page=1;page<=document.getNumberOfPages();page++){
                        stripper.setStartPage(page);stripper.setEndPage(page);LimitedWriter writer=new LimitedWriter(MAX_TEXT-total);
                        stripper.writeText(document,writer);String text=clean(writer.toString());total+=text.length();sections.add(new Section(text,page));
                    }
                }
            }else if(type.equals("docx")){
                if(bytes.length<4||bytes[0]!='P'||bytes[1]!='K')throw invalid("DOCX文件内容与扩展名不符");
                checkZip(bytes);
                try(var document=new XWPFDocument(new ByteArrayInputStream(bytes))){
                    for(IBodyElement element:document.getBodyElements()){
                        String text=element instanceof XWPFParagraph paragraph?paragraph.getText():element instanceof XWPFTable table?table.getText():"";
                        total+=text.length();if(total>MAX_TEXT)throw invalid("文档提取文本超过100万字符");sections.add(new Section(clean(text),null));
                    }
                }
            }else{
                String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
                if(text.length()>MAX_TEXT||text.indexOf('\0')>=0)throw invalid("请上传不超过100万字符的UTF-8纯文本");
                // 空行划分不同规则；标题和正文之间的单个换行保持在同一语义段落。
                for(String paragraph:clean(text).split("\\n(?:[\\t\\p{Zs}]*\\n)+"))sections.add(new Section(paragraph.trim(),null));
            }
            List<KnowledgeDtos.Chunk> chunks=new ArrayList<>();
            // DOCX短段落合并，避免每行生成一个向量；PDF保留页边界。
            StringBuilder pending=new StringBuilder();Integer pendingPage=null;
            for(Section section:sections){
                if(section.text().isBlank())continue;
                if(preserveParagraphs){split(section.text(),null,chunks);continue;}
                if(pending.length()>0&&(!Objects.equals(pendingPage,section.page())||pending.length()+section.text().length()>CHUNK_SIZE)){
                    split(pending.toString(),pendingPage,chunks);pending.setLength(0);
                }
                pendingPage=section.page();if(pending.length()>0)pending.append('\n');pending.append(section.text());
            }
            if(!pending.isEmpty())split(pending.toString(),pendingPage,chunks);
            if(chunks.isEmpty())throw invalid("未提取到可检索文字；扫描件请先转为可复制文本的PDF");
            return new Parsed(filename,HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)),List.copyOf(chunks));
        }catch(BusinessException ex){throw ex;}
        catch(Exception ex){throw invalid("文档无法解析，请检查格式、加密状态或UTF-8编码");}
    }
    private static void split(String text,Integer page,List<KnowledgeDtos.Chunk> chunks){
        for(int start=0;start<text.length();){
            int end=Math.min(text.length(),start+CHUNK_SIZE);if(end<text.length()&&Character.isHighSurrogate(text.charAt(end-1)))end--;
            String part=text.substring(start,end).trim();if(!part.isBlank())chunks.add(new KnowledgeDtos.Chunk(chunks.size(),part,page));
            if(chunks.size()>MAX_CHUNKS)throw invalid("文档分块超过2000，请拆分文档");
            if(end==text.length())break;start=end-60;if(Character.isLowSurrogate(text.charAt(start)))start++;
        }
    }
    private static String clean(String text){return text.replace("\uFEFF","").replace("\r\n","\n").replace('\r','\n').replaceAll("[\\p{Cc}&&[^\\n\\t]]","").trim();}
    private static void checkZip(byte[] bytes)throws IOException{
        long total=0;int entries=0;boolean document=false;byte[] buffer=new byte[8192];
        try(var zip=new java.util.zip.ZipInputStream(new ByteArrayInputStream(bytes))){
            java.util.zip.ZipEntry entry;while((entry=zip.getNextEntry())!=null){
                if(++entries>2000)throw invalid("DOCX内部文件过多，请简化文档");
                if("word/document.xml".equals(entry.getName()))document=true;
                for(int count;(count=zip.read(buffer))!=-1;){total+=count;if(total>32L*1024*1024)throw invalid("DOCX解压内容超过32MiB，请拆分文档");}
            }
        }
        if(!document)throw invalid("文件不是有效的DOCX文档");
    }
    private static BusinessException invalid(String text){return new BusinessException(ErrorCode.INVALID_PARAM,text);}
    private static final class LimitedWriter extends Writer {
        private final StringBuilder text=new StringBuilder();private final int limit;
        LimitedWriter(int limit){this.limit=limit;}
        @Override public void write(char[] buffer,int offset,int length)throws IOException{if(text.length()+length>limit)throw new IOException("Text limit exceeded");text.append(buffer,offset,length);}
        @Override public void flush(){}@Override public void close(){}@Override public String toString(){return text.toString();}
    }
}
