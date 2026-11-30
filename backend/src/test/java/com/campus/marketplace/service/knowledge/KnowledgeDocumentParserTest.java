package com.campus.marketplace.service.knowledge;

import com.campus.marketplace.common.exception.BusinessException;
import org.apache.pdfbox.pdmodel.*;
import org.apache.pdfbox.pdmodel.font.*;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.zip.*;
import static org.assertj.core.api.Assertions.*;

class KnowledgeDocumentParserTest {
    final KnowledgeDocumentParser parser=new KnowledgeDocumentParser();
    MockMultipartFile text(String name,String value){return new MockMultipartFile("file",name,"text/plain",value.getBytes(StandardCharsets.UTF_8));}
    @Test void utf8TextUsesBoundedOverlappingChunksAndKeepsStoredTextUnchanged(){
        String original="校园交易须先核对实物再确认交付。".repeat(70);var parsed=parser.parse(text("guide.md",original));
        assertThat(parsed.filename()).isEqualTo("guide.md");assertThat(parsed.sha256()).hasSize(64);
        assertThat(parsed.chunks()).hasSizeGreaterThan(1);assertThat(parsed.chunks()).allSatisfy(part->{assertThat(part.text().length()).isLessThanOrEqualTo(360);assertThat(part.pageNumber()).isNull();});
        assertThat(parsed.chunks().get(1).text()).startsWith(parsed.chunks().getFirst().text().substring(300));
    }
    @Test void txtAndMarkdownPreserveBlankLineParagraphsAndKeepTitleWithBody(){
        String first="预约交付规则\n核对实物后买卖双方分别确认交付。",second="信用观察规则\n完成交易后观察七天再核对信用。",third="退款指引\n从本人订单详情申请售后。";
        String source="\uFEFF"+first.replace("\n","\r\n")+"\r\n \t\r\n\r\n"+second+"\n\u3000\n"+third;
        for(String extension:new String[]{"txt","md"}){
            var result=parser.parse(text("rules."+extension,source));
            assertThat(result.chunks()).extracting(KnowledgeDtos.Chunk::text).containsExactly(first,second,third);
            assertThat(result.chunks()).extracting(KnowledgeDtos.Chunk::chunkNo).containsExactly(0,1,2);
        }
    }
    @Test void longParagraphSplitsWithoutBorrowingTextFromTheNextRule(){
        String longParagraph="预约详情\n"+"双方核验实物并分别确认交付。".repeat(55),next="信用规则\n七天观察期未结束时不能提前计入履约证据。";
        var result=parser.parse(text("rules.txt",longParagraph+"\n\n"+next));
        assertThat(result.chunks()).hasSizeGreaterThan(2);assertThat(result.chunks().getLast().text()).isEqualTo(next);
        assertThat(result.chunks().subList(0,result.chunks().size()-1)).allSatisfy(part->{assertThat(part.text()).doesNotContain("信用规则");assertThat(part.text().length()).isLessThanOrEqualTo(360);});
        assertThat(result.chunks().getFirst().text()).startsWith("预约详情\n");
    }
    @Test void genuinePdfExtractsTextWithOriginalPageNumbers()throws Exception{
        byte[] bytes;try(var document=new PDDocument();var output=new ByteArrayOutputStream()){
            for(int page=1;page<=2;page++){PDPage sheet=new PDPage();document.addPage(sheet);try(var content=new PDPageContentStream(document,sheet)){content.beginText();content.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA),12);content.newLineAtOffset(20,700);content.showText("Knowledge page "+page);content.endText();}}
            document.save(output);bytes=output.toByteArray();
        }
        var result=parser.parse(new MockMultipartFile("file","rules.pdf","application/pdf",bytes));
        assertThat(result.chunks()).extracting(KnowledgeDtos.Chunk::pageNumber).containsExactly(1,2);
        assertThat(result.chunks().getFirst().text()).contains("Knowledge page 1");
    }
    @Test void genuineDocxExtractsParagraphsAndTablesWithoutHtml()throws Exception{
        byte[] bytes;try(var document=new XWPFDocument();var output=new ByteArrayOutputStream()){
            document.createParagraph().createRun().setText("真实校园规则");document.createTable(1,1).getRow(0).getCell(0).setText("交易双方分别确认");document.write(output);bytes=output.toByteArray();
        }
        var result=parser.parse(new MockMultipartFile("file","rules.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document",bytes));
        assertThat(result.chunks().getFirst().text()).contains("真实校园规则","交易双方分别确认");
    }
    @Test void formatSpoofingEmptyBinaryAndUnsupportedFilesAreRejected(){
        for(var file:new MockMultipartFile[]{text("fake.pdf","plain"),text("fake.docx","plain"),text("run.exe","binary"),text("empty.txt"," "),new MockMultipartFile("file","invalid.txt","text/plain",new byte[]{(byte)0xc3,0x28}),text("binary.txt","a\0b")})
            assertThatThrownBy(()->parser.parse(file)).isInstanceOf(BusinessException.class);
    }
    @Test void imageOnlyPdfRequiresActualTextInsteadOfInventedContent()throws Exception{
        byte[] bytes;try(var document=new PDDocument();var output=new ByteArrayOutputStream()){document.addPage(new PDPage());document.save(output);bytes=output.toByteArray();}
        assertThatThrownBy(()->parser.parse(new MockMultipartFile("file","scan.pdf","application/pdf",bytes))).isInstanceOf(BusinessException.class).hasMessageContaining("未提取");
    }
    @Test void sizeTextAndChunkLimitsAreEnforced(){
        assertThatThrownBy(()->parser.parse(new MockMultipartFile("file","large.txt","text/plain",new byte[(int)KnowledgeDocumentParser.MAX_UPLOAD_BYTES+1]))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->parser.parse(text("long.txt","字".repeat(1_000_001)))).isInstanceOf(BusinessException.class);
        assertThatThrownBy(()->parser.parse(text("many.txt","字".repeat(800_000)))).isInstanceOf(BusinessException.class).hasMessageContaining("2000");
        assertThatThrownBy(()->parser.parse(text("paragraphs.txt","标题\n正文\n\n".repeat(2001)))).isInstanceOf(BusinessException.class).hasMessageContaining("2000");
    }
    @Test void ordinaryZipCannotImpersonateADocx()throws Exception{
        byte[] bytes;try(var out=new ByteArrayOutputStream();var zip=new ZipOutputStream(out)){zip.putNextEntry(new ZipEntry("other.txt"));zip.write("content".getBytes(StandardCharsets.UTF_8));zip.closeEntry();zip.finish();bytes=out.toByteArray();}
        assertThatThrownBy(()->parser.parse(new MockMultipartFile("file","archive.docx","application/zip",bytes))).isInstanceOf(BusinessException.class);
    }
}
