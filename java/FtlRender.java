import freemarker.template.*;
import freemarker.cache.*;
import freemarker.core.Environment;
import java.io.*;
import java.nio.charset.Charset;
import java.util.*;

/**
 * Rendu des templates MPLAB Harmony avec le vrai moteur FreeMarker de MHC (utilities/mhc/lib/freemarker.jar).
 * Usage : java -cp freemarker.jar;. FtlRender <harmonyRoot> <modelFile> <jobsFile>
 *   modelFile : lignes "B\tNOM\ty|n", "S\tNOM\tvaleur", "L\tNOM\tN" suivi de N lignes "\tvaleur"
 *               (\\n, \\t et \\\\ échappés)
 *   jobsFile  : lignes "templateRelatif\tfichierSortieAbsolu"
 * Les erreurs sont écrites sur stderr sous la forme "ERR\ttemplate\tmessage".
 */
public class FtlRender {
    static final Charset CS = Charset.forName("ISO-8859-1");

    static String unesc(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < s.length()) {
                char n = s.charAt(++i);
                if (n == 'n') b.append('\n'); else if (n == 't') b.append('\t'); else if (n == 'r') b.append('\r'); else b.append(n);
            } else b.append(c);
        }
        return b.toString();
    }

    public static void main(String[] args) throws Exception {
        File root = new File(args[0]);
        Map<String, Object> model = new HashMap<String, Object>();
        BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(args[1]), "UTF-8"));
        String line;
        while ((line = r.readLine()) != null) {
            if (line.length() < 2) continue;
            String[] p = line.split("\t", 3);
            if (p[0].equals("B")) model.put(p[1], Boolean.valueOf(p[2].equals("y")));
            else if (p[0].equals("S")) model.put(p[1], unesc(p.length > 2 ? p[2] : ""));
            else if (p[0].equals("L")) {
                int n = Integer.parseInt(p[2]);
                List<String> l = new ArrayList<String>();
                for (int i = 0; i < n; i++) { String v = r.readLine(); l.add(unesc(v.substring(1))); }
                model.put(p[1], l);
            }
        }
        r.close();

        Configuration cfg = new Configuration();
        cfg.setTemplateLoader(new FileTemplateLoader(root));
        cfg.setDefaultEncoding("ISO-8859-1");
        cfg.setLocalizedLookup(false);
        cfg.setTemplateExceptionHandler(new TemplateExceptionHandler() {
            public void handleTemplateException(TemplateException te, Environment env, Writer out) {
                System.err.println("WARN\t" + env.getMainTemplate().getName() + "\t" + te.getMessageWithoutStackTop().replace('\n', ' '));
            }
        });

        BufferedReader j = new BufferedReader(new InputStreamReader(new FileInputStream(args[2]), "UTF-8"));
        int ok = 0, err = 0;
        while ((line = j.readLine()) != null) {
            String[] p = line.split("\t");
            if (p.length < 2) continue;
            try {
                Template t = cfg.getTemplate(p[0]);
                File out = new File(p[1]);
                out.getParentFile().mkdirs();
                Writer w = new OutputStreamWriter(new FileOutputStream(out), CS);
                t.process(model, w);
                w.close();
                ok++;
            } catch (Exception e) {
                err++;
                System.err.println("ERR\t" + p[0] + "\t" + String.valueOf(e.getMessage()).replace('\n', ' '));
            }
        }
        j.close();
        System.out.println("OK " + ok + " ERR " + err);
    }
}
