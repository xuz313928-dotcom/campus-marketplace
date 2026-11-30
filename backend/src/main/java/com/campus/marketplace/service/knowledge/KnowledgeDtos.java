package com.campus.marketplace.service.knowledge;

import java.time.LocalDateTime;
import java.util.List;

public final class KnowledgeDtos {
    private KnowledgeDtos(){}
    public record Doc(String id,String title,String filename,String revision,String status,boolean enabled,int chunkCount,int indexedChunkCount,String error,LocalDateTime updatedAt){}
    public record Chunk(int chunkNo,String text,Integer pageNumber){}
    public record Detail(Doc document,List<Chunk> chunks){}
    public record Published(String id,String title,String revision,LocalDateTime updatedAt,List<Chunk> chunks){}
    public record Status(boolean ready,String engine,String model,Integer dimensions,long documentCount,long publishedCount,long chunkCount,long indexingCount,String message,long maxUploadBytes,List<String> supportedTypes){}
}
