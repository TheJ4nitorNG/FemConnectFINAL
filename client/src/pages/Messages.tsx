import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useUpload } from "@/hooks/use-upload";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Send, ArrowLeft, User, Loader2, MessageCircle, ImagePlus, X } from "lucide-react";
import { isUserOnline, type User as UserType, type Message } from "@shared/schema";
import { formatDistanceToNow } from "date-fns";

interface Conversation {
  partnerId: number;
  lastMessage: Message;
  partner: UserType | undefined;
}

export default function Messages() {
  const { user: currentUser } = useAuth();
  const { uploadFile, isUploading } = useUpload();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [selectedPartnerId, setSelectedPartnerId] = useState<number | null>(null);
  const [messageInput, setMessageInput] = useState("");
  const [pendingImagePath, setPendingImagePath] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Check for ?user= query parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const userId = params.get("user");
    if (userId) {
      setSelectedPartnerId(Number(userId));
    }
  }, []);

  const { data: conversations = [], isLoading: loadingConversations } = useQuery<Conversation[]>({
    queryKey: ["/api/messages/conversations"],
    refetchInterval: 10000,
  });

  // Fetch user info when selected from query param (might not be in conversations yet)
  const { data: selectedUserFromParam } = useQuery<UserType>({
    queryKey: ["/api/users", selectedPartnerId],
    enabled: !!selectedPartnerId && !conversations.find(c => c.partnerId === selectedPartnerId),
    refetchInterval: 15000,
  });

  const { data: messages = [], isLoading: loadingMessages } = useQuery<Message[]>({
    queryKey: ["/api/messages", selectedPartnerId],
    enabled: !!selectedPartnerId,
    refetchInterval: 5000,
  });

  const selectedPartner = conversations.find(c => c.partnerId === selectedPartnerId)?.partner || selectedUserFromParam;

  const sendMessage = useMutation({
    mutationFn: async ({ content, imageUrl }: { content: string; imageUrl?: string | null }) => {
      const res = await apiRequest("POST", "/api/messages", {
        receiverId: selectedPartnerId,
        content,
        imageUrl: imageUrl || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      setMessageInput("");
      setPendingImagePath(null);
      queryClient.invalidateQueries({ queryKey: ["/api/messages", selectedPartnerId] });
      queryClient.invalidateQueries({ queryKey: ["/api/messages/conversations"] });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to send message", description: error.message, variant: "destructive" });
    },
  });

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "Image must be less than 10MB", variant: "destructive" });
      return;
    }

    const uploaded = await uploadFile(file);
    if (uploaded) {
      setPendingImagePath(uploaded.objectPath);
    } else {
      toast({ title: "Failed to upload photo", variant: "destructive" });
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if ((messageInput.trim() || pendingImagePath) && selectedPartnerId) {
      sendMessage.mutate({
        content: messageInput.trim(),
        imageUrl: pendingImagePath,
      });
    }
  };

  const getObjectUrl = (path: string | null | undefined) => {
    if (!path) return null;
    return `/objects/${path.replace("/objects/", "")}`;
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const getProfilePictureUrl = (user: UserType | undefined) => {
    if (!user?.profilePicture) return null;
    return `/objects/${user.profilePicture.replace("/objects/", "")}`;
  };

  if (loadingConversations) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-[60vh]">
          <Loader2 className="w-10 h-10 text-purple-500 animate-spin" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-5xl mx-auto h-[calc(100vh-180px)]">
        <Card className="h-full flex overflow-hidden">
          <div className={`w-full md:w-80 border-r flex-shrink-0 flex flex-col ${selectedPartnerId ? 'hidden md:flex' : 'flex'}`}>
            <div className="p-4 border-b">
              <h2 className="text-lg font-bold text-foreground" data-testid="text-messages-title">Messages</h2>
            </div>
            <ScrollArea className="flex-1">
              {conversations.length === 0 ? (
                <div className="p-6 text-center text-muted-foreground">
                  <MessageCircle className="w-12 h-12 mx-auto mb-3 text-muted-foreground/50" />
                  <p>It's lonely in here!</p>
                  <p className="text-sm mt-1">Send someone a message, silly beans!</p>
                </div>
              ) : (
                <div className="divide-y">
                  {conversations.map((conv) => {
                    const profileUrl = getProfilePictureUrl(conv.partner);
                    const isUnread = !conv.lastMessage.isRead && conv.lastMessage.receiverId === currentUser?.id;
                    const partnerOnline = isUserOnline(conv.partner?.lastActiveAt);
                    return (
                      <button
                        key={conv.partnerId}
                        onClick={() => setSelectedPartnerId(conv.partnerId)}
                        className={`w-full p-4 flex items-center gap-3 hover-elevate text-left ${
                          selectedPartnerId === conv.partnerId ? 'bg-purple-50 dark:bg-purple-900/20' : ''
                        }`}
                        data-testid={`button-conversation-${conv.partnerId}`}
                      >
                        <div className="relative flex-shrink-0">
                          <Avatar className="w-12 h-12">
                            {profileUrl ? (
                              <AvatarImage src={profileUrl} alt={conv.partner?.username} />
                            ) : null}
                            <AvatarFallback>
                              <User className="w-6 h-6" />
                            </AvatarFallback>
                          </Avatar>
                          {partnerOnline && (
                            <span
                              className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 ring-2 ring-white dark:ring-gray-900"
                              title="Online & available to chat"
                            />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-medium truncate ${isUnread ? 'text-foreground' : 'text-foreground/80'}`}>
                              {conv.partner?.username || "Unknown"}
                            </span>
                            {conv.lastMessage.createdAt && (
                              <span className="text-xs text-muted-foreground flex-shrink-0">
                                {formatDistanceToNow(new Date(conv.lastMessage.createdAt), { addSuffix: false })}
                              </span>
                            )}
                          </div>
                          <p className={`text-sm truncate ${isUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                            {conv.lastMessage.senderId === currentUser?.id ? 'You: ' : ''}
                            {conv.lastMessage.content || (conv.lastMessage.imageUrl ? 'Sent a photo' : '')}
                          </p>
                        </div>
                        {isUnread && (
                          <div className="w-2.5 h-2.5 rounded-full bg-purple-500 flex-shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>

          <div className={`flex-1 flex flex-col ${selectedPartnerId ? 'flex' : 'hidden md:flex'}`}>
            {selectedPartnerId && selectedPartner ? (
              <>
                <div className="p-4 border-b flex items-center gap-3">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="md:hidden"
                    onClick={() => setSelectedPartnerId(null)}
                    data-testid="button-back-conversations"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </Button>
                  <button
                    onClick={() => setLocation(`/profile/${selectedPartnerId}`)}
                    className="flex items-center gap-3 hover-elevate rounded-lg p-1 -m-1"
                    data-testid="button-view-profile"
                  >
                    <div className="relative">
                      <Avatar className="w-10 h-10">
                        {getProfilePictureUrl(selectedPartner) ? (
                          <AvatarImage src={getProfilePictureUrl(selectedPartner)!} alt={selectedPartner.username} />
                        ) : null}
                        <AvatarFallback>
                          <User className="w-5 h-5" />
                        </AvatarFallback>
                      </Avatar>
                      {isUserOnline(selectedPartner.lastActiveAt) && (
                        <span
                          className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 ring-2 ring-white dark:ring-gray-900"
                          title="Online & available to chat"
                        />
                      )}
                    </div>
                    <div className="text-left">
                      <p className="font-medium text-foreground">{selectedPartner.username}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                        <span>{selectedPartner.role}</span>
                        {isUserOnline(selectedPartner.lastActiveAt) && (
                          <span className="text-green-600 dark:text-green-400 font-medium">• Online</span>
                        )}
                      </p>
                    </div>
                  </button>
                </div>

                <ScrollArea className="flex-1 p-4">
                  {loadingMessages ? (
                    <div className="flex justify-center py-10">
                      <Loader2 className="w-6 h-6 text-purple-500 animate-spin" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="text-center text-muted-foreground py-10">
                      <p>It's empty in here!</p>
                      <p className="text-sm">Say hai!</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {messages.map((msg) => {
                        const isOwn = msg.senderId === currentUser?.id;
                        const msgImageUrl = getObjectUrl(msg.imageUrl);
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${isOwn ? 'justify-end' : 'justify-start'}`}
                            data-testid={`message-${msg.id}`}
                          >
                            <div
                              className={`max-w-[75%] rounded-2xl px-4 py-2 ${
                                isOwn
                                  ? 'bg-purple-500 text-white rounded-br-md'
                                  : 'bg-muted text-foreground rounded-bl-md'
                              }`}
                            >
                              {msgImageUrl && (
                                <img
                                  src={msgImageUrl}
                                  alt="Shared photo"
                                  onClick={() => setLightboxImage(msgImageUrl)}
                                  className="rounded-xl max-w-full max-h-64 object-cover cursor-pointer mb-1.5"
                                  data-testid={`message-image-${msg.id}`}
                                />
                              )}
                              {msg.content && <p className="break-words">{msg.content}</p>}
                              {msg.createdAt && (
                                <p className={`text-xs mt-1 ${isOwn ? 'text-purple-200' : 'text-muted-foreground'}`}>
                                  {formatDistanceToNow(new Date(msg.createdAt), { addSuffix: true })}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </ScrollArea>

                {pendingImagePath && (
                  <div className="px-4 pt-3 pb-1 border-t flex items-center gap-3">
                    <div className="relative inline-block">
                      <img
                        src={getObjectUrl(pendingImagePath)!}
                        alt="Selected preview"
                        className="h-16 w-16 object-cover rounded-lg border"
                      />
                      <button
                        type="button"
                        onClick={() => setPendingImagePath(null)}
                        className="absolute -top-2 -right-2 p-1 bg-red-500 text-white rounded-full shadow"
                        title="Remove photo"
                        data-testid="button-remove-pending-photo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="text-xs text-muted-foreground">Photo ready to send</span>
                  </div>
                )}

                <form onSubmit={handleSend} className="p-4 border-t flex gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                    data-testid="input-message-photo"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading || sendMessage.isPending}
                    title="Send a photo"
                    data-testid="button-attach-photo"
                  >
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ImagePlus className="w-4 h-4" />
                    )}
                  </Button>
                  <Input
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    placeholder="Type a message..."
                    className="flex-1"
                    data-testid="input-message"
                  />
                  <Button
                    type="submit"
                    disabled={(!messageInput.trim() && !pendingImagePath) || isUploading || sendMessage.isPending}
                    data-testid="button-send-message"
                  >
                    {sendMessage.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </Button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-muted-foreground">
                <div className="text-center">
                  <MessageCircle className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
                  <p className="text-lg font-medium">Keep da convo flowing</p>
                  <p className="text-sm">or send a new message from someone's profile!</p>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      {lightboxImage && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img
              src={lightboxImage}
              alt="Full size photo"
              className="max-w-full max-h-[90vh] object-contain rounded-lg"
            />
            <button
              onClick={() => setLightboxImage(null)}
              className="absolute top-4 right-4 p-2 bg-white/20 hover:bg-white/30 rounded-full text-white transition-colors"
              data-testid="button-close-message-lightbox"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}
    </Layout>
  );
}
