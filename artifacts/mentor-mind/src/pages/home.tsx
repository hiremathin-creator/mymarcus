import { Link } from "wouter";
import { useListMentors } from "@workspace/api-client-react";
import { Plus, ChevronRight, User, BookMarked, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "framer-motion";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export default function Home() {
  const { data: mentors, isLoading } = useListMentors();

  return (
    <div className="space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-4">
          <h1 className="text-4xl md:text-5xl font-serif text-foreground">The Study</h1>
          <p className="text-lg font-sans text-muted-foreground leading-relaxed">
            Your private gallery of minds. Ingest their works, learn their perspectives, and interrogate their decisions.
          </p>
        </div>
        <Link href="/mentors/new" className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2 shrink-0 shadow-sm border border-primary-border">
          <Plus className="mr-2 h-4 w-4" />
          Add Mentor
        </Link>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[280px] w-full rounded-lg bg-card/50" />
          ))}
        </div>
      ) : !mentors || mentors.length === 0 ? (
        <div className="py-24 flex flex-col items-center justify-center text-center space-y-6 border border-dashed border-border/60 rounded-lg bg-card/20">
          <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center border border-border/50">
            <User className="h-8 w-8 text-muted-foreground" />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-serif">The room is empty</h3>
            <p className="text-muted-foreground font-sans max-w-sm">
              Begin by adding a mentor to your study. Provide a name, a description, and begin uploading their knowledge.
            </p>
          </div>
          <Link href="/mentors/new" className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2">
            Add Your First Mentor
          </Link>
        </div>
      ) : (
        <motion.div 
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ staggerChildren: 0.1 }}
        >
          {mentors.map((mentor, i) => (
            <motion.div
              key={mentor.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.1 }}
            >
              <Link href={`/mentors/${mentor.id}`}>
                <Card className="group h-full flex flex-col cursor-pointer transition-all duration-300 hover:border-primary/40 hover:bg-accent/50 bg-card/80 border-border/50">
                  <CardHeader className="space-y-4">
                    <Avatar className="h-16 w-16 border-2 border-border group-hover:border-primary/30 transition-colors">
                      <AvatarImage src={mentor.imageUrl || undefined} alt={mentor.name} className="object-cover" />
                      <AvatarFallback className="bg-muted font-serif text-lg text-muted-foreground">
                        {mentor.name.substring(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="space-y-1">
                      <CardTitle className="font-serif text-xl group-hover:text-primary transition-colors flex items-center justify-between">
                        {mentor.name}
                        <ChevronRight className="h-4 w-4 opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-primary" />
                      </CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="flex-1">
                    <p className="text-sm font-sans text-muted-foreground line-clamp-3 leading-relaxed">
                      {mentor.description}
                    </p>
                  </CardContent>
                  <CardFooter className="pt-4 border-t border-border/40 gap-4 font-sans text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <BookMarked className="h-3.5 w-3.5" />
                      <span>{mentor.documentCount} docs</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>{mentor.conversationCount} chats</span>
                    </div>
                  </CardFooter>
                </Card>
              </Link>
            </motion.div>
          ))}
        </motion.div>
      )}
    </div>
  );
}
