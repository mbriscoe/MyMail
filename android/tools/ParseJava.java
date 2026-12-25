import java.io.*;
import java.util.*;
import javax.tools.*;
import com.sun.source.util.JavacTask;
public class ParseJava {
    public static void main(String[] args) throws Exception {
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        DiagnosticCollector<JavaFileObject> diagnostics = new DiagnosticCollector<>();
        try (StandardJavaFileManager files = compiler.getStandardFileManager(diagnostics, null, null)) {
            JavacTask task = (JavacTask) compiler.getTask(null, files, diagnostics, List.of("-proc:none"), null, files.getJavaFileObjectsFromStrings(Arrays.asList(args)));
            task.parse();
            boolean failed = false;
            for (Diagnostic<?> d : diagnostics.getDiagnostics()) {
                System.out.println(d);
                if (d.getKind() == Diagnostic.Kind.ERROR) failed = true;
            }
            if (failed) System.exit(1);
            System.out.println("Java syntax parsed successfully: " + args.length + " files. This is not an Android compilation.");
        }
    }
}
