"use client"

import { useState } from "react"
import Form from "@rjsf/core"
import validator from "@rjsf/validator-ajv8"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Loader2, Play, Sparkles, Info } from 'lucide-react'

interface ActorFormProps {
  schema: any // The input schema for the actor
  onSubmit: (formData: any) => void // Function to trigger actor execution
  loading: boolean
  isFallback?: boolean // Whether this is a fallback schema
}

export function ActorForm({ schema, onSubmit, loading, isFallback = false }: ActorFormProps) {
  const [formData, setFormData] = useState({})
  const [jsonInput, setJsonInput] = useState("{}")
  const [jsonError, setJsonError] = useState("")

  const handleSubmit = ({ formData }: { formData: any }) => {
    if (isFallback) {
      // For fallback schemas, parse the JSON input
      try {
        const parsedInput = JSON.parse(jsonInput)
        onSubmit(parsedInput)
      } catch (error) {
        setJsonError("Invalid JSON format. Please check your input.")
        return
      }
    } else {
      onSubmit(formData)
    }
  }

  const handleChange = ({ formData }: { formData: any }) => {
    setFormData(formData)
  }

  const handleJsonChange = (value: string) => {
    setJsonInput(value)
    setJsonError("")
    
    // Try to parse JSON to validate it
    try {
      JSON.parse(value)
      setJsonError("")
    } catch (error) {
      setJsonError("Invalid JSON format")
    }
  }

  // Custom UI schema for better styling
  const uiSchema = {
    "ui:submitButtonOptions": {
      norender: true, // We'll render our own submit button
    },
  }

  // Custom widgets for better integration with shadcn/ui
  const widgets = {}

  if (isFallback) {
    return (
      <div className="space-y-6">
        <Alert className="bg-yellow-900/20 border-yellow-500/30">
          <Info className="h-4 w-4" />
          <AlertDescription className="text-yellow-300">
            This actor doesn't have a defined input schema. You can provide custom JSON input below.
          </AlertDescription>
        </Alert>
        
        <div className="space-y-2">
          <Label htmlFor="jsonInput" className="text-purple-200 font-medium">
            JSON Input
          </Label>
          <Textarea
            id="jsonInput"
            value={jsonInput}
            onChange={(e) => handleJsonChange(e.target.value)}
            placeholder='{"key": "value"}'
            className="bg-black/20 border-purple-500/30 text-white placeholder:text-purple-300/50 focus:border-purple-400 focus:ring-purple-400/20 min-h-[120px] font-mono"
            disabled={loading}
          />
          {jsonError && (
            <p className="text-red-400 text-sm">{jsonError}</p>
          )}
        </div>

        <Button
          onClick={() => handleSubmit({ formData: {} })}
          className="w-full gradient-button hover:scale-105 transition-all duration-200 text-white font-semibold py-4 text-lg glow-purple"
          disabled={loading || !!jsonError}
          size="lg"
        >
          {loading ? (
            <>
              <Loader2 className="mr-3 h-5 w-5 animate-spin" />
              Executing Actor...
            </>
          ) : (
            <>
              <Play className="mr-3 h-5 w-5" />
              <Sparkles className="mr-2 h-4 w-4" />
              Run Actor
            </>
          )}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <Form
        schema={schema}
        uiSchema={uiSchema}
        formData={formData}
        onChange={handleChange}
        onSubmit={handleSubmit}
        validator={validator}
        widgets={widgets}
        className="space-y-4"
      >
        <Button
          type="submit"
          className="w-full gradient-button hover:scale-105 transition-all duration-200 text-white font-semibold py-4 text-lg glow-purple"
          disabled={loading}
          size="lg"
        >
          {loading ? (
            <>
              <Loader2 className="mr-3 h-5 w-5 animate-spin" />
              Executing Actor...
            </>
          ) : (
            <>
              <Play className="mr-3 h-5 w-5" />
              <Sparkles className="mr-2 h-4 w-4" />
              Run Actor
            </>
          )}
        </Button>
      </Form>
    </div>
  )
}
