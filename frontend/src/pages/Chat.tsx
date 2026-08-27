import { useState, useRef, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Send, Bot, User, Loader2, Paperclip } from 'lucide-react'
import { chatApi } from '../lib/api'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

interface PendingConfirmation {
  question: string
  details: Record<string, any>
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: 'Bonjour ! Je suis votre assistant IA pour la facturation. Je peux vous aider à créer des factures, catégoriser des dépenses, relancer des clients, ou répondre à vos questions financières. Comment puis-je vous aider aujourd\'hui ?',
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages, pendingConfirmation])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || isLoading || pendingConfirmation) return

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input,
      timestamp: new Date(),
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setIsLoading(true)

    try {
      const data = await chatApi.sendMessage(input)

      if (data.status === 'confirmation_required') {
        setPendingConfirmation({
          question: data.question || 'Confirmer cette action ?',
          details: data.details || {},
        })
      } else {
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: data.response || 'Je n\'ai pas pu traiter votre demande.',
          timestamp: new Date(),
        }
        setMessages(prev => [...prev, assistantMessage])
      }
    } catch (error) {
      // Fallback to mock response if API fails
      setTimeout(() => {
        const mockResponse: Message = {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: 'Je suis actuellement en mode démo. Pour utiliser les fonctionnalités complètes de l\'assistant IA, assurez-vous que le backend est démarré. Je peux vous aider avec: création de factures, catégorisation de dépenses, relance de clients, et résumés financiers.',
          timestamp: new Date(),
        }
        setMessages(prev => [...prev, mockResponse])
      }, 1000)
    } finally {
      setIsLoading(false)
    }
  }

  const handleConfirmation = async (confirmed: boolean) => {
    if (!pendingConfirmation) return
    setPendingConfirmation(null)
    setIsLoading(true)

    try {
      const data = await chatApi.confirmAction(confirmed)
      const assistantMessage: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: data.response || (confirmed ? 'Action confirmée.' : 'Action annulée.'),
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, assistantMessage])
    } catch (error) {
      const errorMessage: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: 'Une erreur est survenue lors du traitement de la confirmation.',
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsLoading(false)
    }
  }

  const handleAttachClick = () => {
    if (isLoading || isUploading || pendingConfirmation) return
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Réinitialise l'input tout de suite pour permettre de réimporter le
    // même fichier une seconde fois si besoin (sinon onChange ne se
    // redéclenche pas pour un fichier identique).
    e.target.value = ''
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.csv')) {
      const errorMessage: Message = {
        id: Date.now().toString(),
        role: 'assistant',
        content: 'Seuls les fichiers .csv sont acceptés pour le rapprochement bancaire.',
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, errorMessage])
      return
    }

    const fileMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: `📎 ${file.name}`,
      timestamp: new Date(),
    }
    setMessages(prev => [...prev, fileMessage])
    setIsUploading(true)

    try {
      const data = await chatApi.uploadCsv(file)
      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.response || 'Fichier importé.',
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, assistantMessage])
    } catch (error) {
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: "Erreur lors de l'import du fichier. Vérifie que le backend et l'assistant sont bien démarrés.",
        timestamp: new Date(),
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Assistant IA</h1>
        <p className="text-gray-500 dark:text-gray-400 mt-1">Interagissez avec l'agent intelligent pour gérer votre facturation</p>
      </div>

      <Card className="h-[calc(100vh-200px)] flex flex-col border-gray-200 dark:border-gray-700">
        <CardHeader className="border-b border-gray-200 dark:border-gray-700">
          <CardTitle className="flex items-center gap-2 text-gray-900 dark:text-gray-100">
            <Bot className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            Conversation avec l'assistant
          </CardTitle>
          <CardDescription className="text-gray-500 dark:text-gray-400">
            Posez vos questions en langage naturel
          </CardDescription>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col overflow-hidden p-4">
          <div className="flex-1 overflow-y-auto space-y-4 mb-4 pr-2">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {message.role === 'assistant' && (
                  <div className="h-8 w-8 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                    <Bot className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  </div>
                )}
                <div
                  className={`max-w-[70%] rounded-lg p-3 ${
                    message.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  }`}
                >
                  <p className="text-sm whitespace-pre-wrap">{message.content}</p>
                  <p className={`text-xs mt-1 opacity-70 ${message.role === 'user' ? 'text-blue-100' : 'text-gray-500 dark:text-gray-400'}`}>
                    {message.timestamp.toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                {message.role === 'user' && (
                  <div className="h-8 w-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center flex-shrink-0">
                    <User className="h-4 w-4 text-gray-600 dark:text-gray-300" />
                  </div>
                )}
              </div>
            ))}

            {(isLoading || isUploading) && (
              <div className="flex gap-3 justify-start">
                <div className="h-8 w-8 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                  <Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
                </div>
                <div className="bg-gray-100 dark:bg-gray-800 rounded-lg p-3">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    {isUploading ? 'Import du fichier...' : "L'assistant réfléchit..."}
                  </p>
                </div>
              </div>
            )}

            {pendingConfirmation && (
              <div className="flex gap-3 justify-start">
                <div className="h-8 w-8 rounded-full bg-yellow-100 dark:bg-yellow-900/30 flex items-center justify-center flex-shrink-0">
                  <Bot className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
                </div>
                <div className="max-w-[70%] rounded-lg p-3 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800">
                  <p className="text-sm text-gray-900 dark:text-gray-100 mb-3 whitespace-pre-wrap">
                    {pendingConfirmation.question}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => handleConfirmation(true)}>
                      Confirmer
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleConfirmation(false)}>
                      Annuler
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
          <form onSubmit={handleSubmit} className="flex gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleAttachClick}
              disabled={isLoading || isUploading || !!pendingConfirmation}
              title="Importer un relevé bancaire (.csv)"
            >
              <Paperclip className="h-4 w-4" />
            </Button>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Tapez votre message..."
              disabled={isLoading || isUploading || !!pendingConfirmation}
              className="bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100"
            />
            <Button type="submit" disabled={isLoading || isUploading || !!pendingConfirmation || !input.trim()}>
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}