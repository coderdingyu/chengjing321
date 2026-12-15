package com.interviewos.ai;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import javax.imageio.ImageIO;
import java.nio.file.*;
import java.util.concurrent.TimeUnit;
/** FR-RESUME-02: bounded optional Tesseract; transient page images are deleted. */
@Component
public class LocalResumeOcr implements ResumeOcrPort {
    private final String command,language;
    public LocalResumeOcr(@Value("${interviewos.resume.ocr-command:}")String command,@Value("${interviewos.resume.ocr-language:chi_sim+eng}")String language){this.command=command;this.language=language;}
    public String extractPdf(byte[] pdf)throws Exception {
        if(command.isBlank())return "";
        Path dir=Files.createTempDirectory("chengjing-resume-ocr-");
        try(var doc=Loader.loadPDF(pdf)){
            var renderer=new PDFRenderer(doc);var text=new StringBuilder();
            for(int i=0;i<Math.min(8,doc.getNumberOfPages());i++){
                Path image=dir.resolve("page.png"), output=dir.resolve("page"), log=dir.resolve("error.txt");
                ImageIO.write(renderer.renderImageWithDPI(i,140),"png",image.toFile());
                var process=new ProcessBuilder(command,image.toString(),output.toString(),"-l",language,"--psm","3").redirectOutput(ProcessBuilder.Redirect.DISCARD).redirectError(log.toFile()).start();
                if(!process.waitFor(12,TimeUnit.SECONDS)){process.destroyForcibly();process.waitFor(3,TimeUnit.SECONDS);return "";}
                if(process.exitValue()!=0)return "";
                text.append(Files.readString(dir.resolve("page.txt"))).append('\n');if(text.length()>20000)break;
            }return text.toString();
        }finally{try(var files=Files.list(dir)){for(Path p:files.toList())Files.deleteIfExists(p);}Files.deleteIfExists(dir);}
    }
}
