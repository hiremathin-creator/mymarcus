import { Link } from "wouter";
import { BookOpen } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center space-y-6">
      <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center border border-border/50 opacity-50">
        <BookOpen className="h-8 w-8 text-muted-foreground" />
      </div>
      <div className="space-y-2">
        <h1 className="text-4xl font-serif text-foreground">A Lost Page</h1>
        <p className="text-muted-foreground font-sans max-w-md mx-auto">
          The manuscript you are looking for has been misplaced or does not exist in this library.
        </p>
      </div>
      <Link 
        href="/" 
        className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-9 px-4 py-2"
      >
        Return to the Study
      </Link>
    </div>
  );
}
