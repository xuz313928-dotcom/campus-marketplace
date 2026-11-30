package com.campus.marketplace.service.algorithm;
import java.util.*;
/** 随机子采样隔离树，叶节点补 c(n)，异常分 2^(-E[h]/c(psi))。 */
public final class IsolationForest {
    public record Node(int feature,double split,int size,Node left,Node right) {}
    public record Model(int sampleSize,double[] medians,List<Node> trees) {}
    private IsolationForest(){}
    public static Model fit(List<double[]> raw,int treeCount,int sampleSize,long seed){
        if(raw.size()<2||treeCount<1||sampleSize<2)throw new IllegalArgumentException("Insufficient forest samples");
        int width=raw.getFirst().length;
        if(width<1||raw.stream().anyMatch(x->x.length!=width))throw new IllegalArgumentException("Feature width mismatch");
        double[] medians=new double[width];
        for(int j=0;j<width;j++){final int k=j;double[] v=raw.stream().mapToDouble(x->x[k]).filter(Double::isFinite).sorted().toArray();
            medians[j]=v.length==0?0:v.length%2==1?v[v.length/2]:(v[v.length/2-1]+v[v.length/2])/2;}
        List<double[]> rows=raw.stream().map(x->impute(x,medians)).toList();
        Random random=new Random(seed);int n=Math.min(sampleSize,rows.size()),depth=(int)Math.ceil(Math.log(n)/Math.log(2));
        List<Node> trees=new ArrayList<>();
        for(int i=0;i<treeCount;i++){List<double[]> shuffled=new ArrayList<>(rows);Collections.shuffle(shuffled,random);
            trees.add(build(shuffled.subList(0,n),0,depth,random));}
        return new Model(n,medians,List.copyOf(trees));
    }
    private static Node build(List<double[]> rows,int depth,int limit,Random random){
        if(rows.size()<=1||depth>=limit)return new Node(-1,0,rows.size(),null,null);
        List<Integer> variable=new ArrayList<>();int width=rows.getFirst().length;
        for(int j=0;j<width;j++){double lo=Double.POSITIVE_INFINITY,hi=Double.NEGATIVE_INFINITY;
            for(double[] row:rows){lo=Math.min(lo,row[j]);hi=Math.max(hi,row[j]);}if(hi>lo)variable.add(j);}
        if(variable.isEmpty())return new Node(-1,0,rows.size(),null,null);
        int feature=variable.get(random.nextInt(variable.size()));double lo=Double.POSITIVE_INFINITY,hi=Double.NEGATIVE_INFINITY;
        for(double[] row:rows){lo=Math.min(lo,row[feature]);hi=Math.max(hi,row[feature]);}
        double split=lo+random.nextDouble()*(hi-lo);List<double[]> left=new ArrayList<>(),right=new ArrayList<>();
        for(double[] row:rows)(row[feature]<=split?left:right).add(row);
        if(left.isEmpty()||right.isEmpty())return new Node(-1,0,rows.size(),null,null);
        return new Node(feature,split,rows.size(),build(left,depth+1,limit,random),build(right,depth+1,limit,random));
    }
    public static double score(Model model,double[] row){
        if(model.trees()==null||model.trees().isEmpty())throw new IllegalArgumentException("Untrained forest");
        double[] x=impute(row,model.medians());double h=model.trees().stream().mapToDouble(n->path(n,x,0)).average().orElseThrow();
        return Math.pow(2,-h/normalizer(model.sampleSize()));
    }
    private static double path(Node n,double[] x,int depth){
        return n.feature()<0?depth+normalizer(n.size()):path(x[n.feature()]<=n.split()?n.left():n.right(),x,depth+1);
    }
    public static double normalizer(int n){if(n<=1)return 0;double harmonic=0;for(int k=1;k<n;k++)harmonic+=1.0/k;return 2*harmonic-2.0*(n-1)/n;}
    public static double[] impute(double[] row,double[] median){
        if(row.length!=median.length)throw new IllegalArgumentException("Feature schema mismatch");
        double[] v=new double[row.length*2];for(int i=0;i<row.length;i++){
            boolean missing=!Double.isFinite(row[i]);v[i]=missing?median[i]:row[i];v[row.length+i]=missing?1:0;}return v;
    }
}
